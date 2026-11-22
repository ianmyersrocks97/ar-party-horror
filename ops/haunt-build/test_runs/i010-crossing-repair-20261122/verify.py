from pathlib import Path
import json,hashlib,subprocess,datetime,shutil,importlib.util
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';OUT=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
receipt=json.loads((OPS/'reviews/root-crossing-ward-integration.json').read_text(encoding='utf-8-sig'))
before={p:sha(ROOT/p) for p in receipt['sourceHashes']}
checks=[]
for label,files in [('probe',['ops/haunt-build/test_runs/i010-independent-consumer/probe.cjs']),('regression',['gameplay-dev/minotaur-scene/sandbox/content/'+f for f in ['crossing-ward-runtime.test.cjs','profession-tracking.test.cjs','robot-runtime.test.cjs']]),('phone',['gameplay-dev/minotaur-scene/sandbox/content/crossing-ward.browser.test.cjs'])]:
 cmd=['node','--test','--test-concurrency=1','--test-reporter=tap',*files]
 artifacts={p:sha(ROOT/p) for p in receipt['phoneEvidence']} if label=='phone' else {}
 for p in artifacts:
  dst=OUT/'phone-before'/Path(p).name;assert not dst.exists();shutil.copy2(ROOT/p,dst)
 result=subprocess.run(cmd,cwd=ROOT,capture_output=True);log=OUT/(label+'.tap');assert not log.exists();log.write_bytes(result.stdout+result.stderr)
 after={}
 for p,h in artifacts.items():
  dst=OUT/'phone-after'/Path(p).name;dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(ROOT/p,dst);after[p]=sha(dst);shutil.copy2(OUT/'phone-before'/Path(p).name,ROOT/p);assert sha(ROOT/p)==h
 changes=[p for p,h in before.items() if sha(ROOT/p)!=h]
 checks.append({'label':label,'command':cmd,'exitCode':result.returncode,'sourceChanges':changes,'log':str(log.relative_to(ROOT)),'logSha256':sha(log),'phoneBefore':artifacts,'phoneAfter':after,'historicalPhoneRestoredExactly':all(sha(ROOT/p)==h for p,h in artifacts.items())})
 print(label,result.returncode,result.stdout.decode(errors='replace')[-170:])
 assert result.returncode==0 and not changes
(OUT/'checks.json').write_text(json.dumps(checks,indent=2)+'\n')
review={'schema':'haunt-build/root-crossing-ward-crossing-repair/1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'status':'FROZEN_FOR_INDEPENDENT_RETEST','baseCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'sourceHashes':before,'finding':{'path':'ops/haunt-build/reviews/terra-crossing-ward-consumer-review.json','sha256':sha(OPS/'reviews/terra-crossing-ward-consumer-review.json'),'id':'I010-CROSSING-AUTHORITY-BOUNDARY'},'repair':['Capture exact state/room/monster map/object and semantic authority plus crossing ward store/placements before first clock; validate after that callback. Preserve all callback changes without applying movement.','Use one validated timestamp for every predicate and movement/trail/alarm commit on the actual runtime, retaining identity-sensitive module authority. Defer observer events until completion; restore hooks only if still owned.','Retain machine disable/distraction, expiry, both directions/species, one-use world wards, Hunter trail and alarm semantics. No generic tick or transaction rewrite.'],'checks':checks,'focused':{'path':'ops/haunt-build/test_runs/i010-consumer-20261122/focused-repair-v1-result.json','sha256':sha(OPS/'test_runs/i010-consumer-20261122/focused-repair-v1-result.json'),'result':'188 passed, 0 failed; test alarm fixture label corrected to canonical D216 afterwards; fresh regression run binds final test bytes.'},'limits':['Local DEV consumer only; no physical phone, Grok, SYSTEM_VERIFIED or public release claim.']}
p=OPS/'reviews/root-crossing-ward-crossing-repair.json';assert not p.exists();p.write_text(json.dumps(review,indent=2)+'\n')
s=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);db=m.connect();m.transition(db,'I-010-crossing-wards','REVIEW',owner='root:I010-repair',reason='Complete independently reproduced crossing authority family repaired; original12 probes, focused188, additional tracking/robot controls and fresh2phone pass; pending independent retest.',evidence=[str(p.relative_to(ROOT)).replace('\\','/')]);m.audit(db);m.export(db)
print('FROZEN',sha(p))
