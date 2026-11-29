import sys,json,hashlib,subprocess,datetime
from pathlib import Path
ROOT=Path(__file__).resolve().parents[4];OUT=Path(__file__).parent
sys.path.insert(0,str(ROOT/'ops/haunt-build'));import campaign as c
result=json.loads((OUT/'candidate-server-result.json').read_text())
assert result['passed'] and result['counts']=={'tests':976,'pass':976,'fail':0,'cancelled':0,'skipped':0}
manifest=json.loads((OUT/'p010-candidate.json').read_text())
for p,sha in manifest['files'].items():assert hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==sha,p
claims=json.loads((OUT/'claims.json').read_text())
report={'schema':'haunt-build/root-p010-runtime-candidate/1','at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'workspace':str(ROOT),'branch':'build/haunt-full-roster-20261121','author':'root gpt-6-astra','jobId':claims['P010']['id'],'jobRevision':claims['P010']['revision'],'entries':json.loads(claims['P010']['entries']),'verdict':'GATED_SERVER_CANDIDATE_PENDING_INDEPENDENT_CONTRACT_REVIEW','source':{'path':'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md','line':1081,'rowSha256':'73bf77df239d2fbfea5aff8e7aacf4df99920006356dd4f676f34efb941bb7ae'},'changes':['Authoritative dynamic teammate hold routing with server progression and unpublished catalog gates.','Opaque per-actor module token and command context captured before tick/clock; exclusive 1500ms transport lease and source 3000ms care.','Begin/confirm authenticated signatures stored before fallible response callbacks; completed module receipts bound to exact begin and confirm commands.','Explicit damage/movement/disconnect interruptions, target unrelated holds and concurrent leader compatibility.','Participant-only result/hold projection; raw module ledger removed from public snapshots.','Saved completed provenance and input watermark validation; no live hold/token restored; STOP retains completed retry protection.'],'sourceHashes':manifest['files'],'verification':{'focused':{'tests':37,'pass':37,'fail':0,'log':'ops/haunt-build/test_runs/roster-resume-20261128/p010-final.tap'},'sealedServerSuite':result,'initialRegression':{'tests':961,'pass':961,'scope':'Early candidate run, superseded for seal by976 stable-source run.'}},'independentReview':{'status':'PENDING','taskId':'node:delegated-task:command%3Amcp%3Aa29ce7d5-c3d5-4af6-9811-01bd92a4991a%3Adelegate-task%3A7c4bb3e8-f6fd-4ca8-b1e0-5f5024afc659'},'limitations':['P91 remains absent from playable catalog. Tests explicitly inject a temporary catalog row; do not mistake fixture checks for tier release.','UI selector/keyboard/pointer and real390px HTTP/browser journeys pending. No production or physical AR touch proof.','Grok remains ENV_BLOCKED; no formal per-ID promotion or whole-haunt acceptance.','Native P2 physical phone gate and historical persistent-preview/deployment approval blocker retained.']}
artifact=ROOT/'ops/haunt-build/reviews/root-p010-runtime-20261128.json'
artifact.write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
base='gameplay-dev/minotaur-scene/sandbox/content/'
paths=[base+n for n in ['profession-faith-leader-runtime.cjs','profession-faith-leader-runtime.test.cjs','runtime.cjs','world-runtime.cjs','session-checkpoints.cjs']]
paths.append(artifact.relative_to(ROOT).as_posix())
paths += ['ops/haunt-build/test_runs/roster-resume-20261128/'+n for n in ['p010-candidate.json','p010-final.tap','candidate-before.json','candidate-server-result.json','candidate-server.tap','verify-candidate.py']]
assert not subprocess.check_output(['git','diff','--cached','--name-only'],cwd=ROOT,text=True).strip()
subprocess.run(['git','-c','core.autocrlf=false','add','-f','--',*paths],cwd=ROOT,check=True)
assert set(subprocess.check_output(['git','diff','--cached','--name-only'],cwd=ROOT,text=True).splitlines())==set(paths)
subprocess.run(['git','commit','-m','Wire gated Faith Leader authenticated server holds'],cwd=ROOT,check=True)
commit=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()
(OUT/'p010-commit.json').write_text(json.dumps({'commit':commit,'paths':paths,'candidateSha256':hashlib.sha256((OUT/'p010-candidate.json').read_bytes()).hexdigest(),'tests':'976/976 stable-source server tests, including37 focused gated-fixture cases','review':'Sol pending; no Grok acceptance or tier release'},indent=2)+'\n')
db=c.connect();c.transition(db,claims['P010']['id'],'REVIEW',owner='root:P010-runtime-20261128',reason=f'Gated server candidate {commit};976/976 stable-source tests including37 explicit fixture checks. Existing module unchanged. Sol independent contract review pending; UI/390px/public activation and Grok remain pending. No promotion.',evidence=['ops/haunt-build/reviews/root-p010-runtime-20261128.json','ops/haunt-build/test_runs/roster-resume-20261128/p010-commit.json','ops/haunt-build/test_runs/roster-resume-20261128/candidate-server-result.json']);c.export(db)
p=ROOT/'ops/haunt-build/continuation.json';v=json.loads(p.read_text());v['lastCommittedCandidate']=commit
v['workingBatch']['P010'].update({'status':'Committed gated candidate under Sol review','candidateCommit':commit,'fullRegression':'976/976 stable-source server tests; candidate-server-result.json'})
v['workingBatch']['status']='BOUNDED_CANDIDATES_COMMITTED_WITH_WORKERS_ACTIVE'
v['verifiedRuns'].append({'scope':'Stable current server suite plus gated P010 fixture and isolated I011 module; no browser/native/full-roster claim','tests':976,'passed':976,'failed':0,'candidateCommit':commit,'evidence':'ops/haunt-build/test_runs/roster-resume-20261128/candidate-server-result.json'})
v['nextTasks']=[x for x in v['nextTasks'] if not x.startswith('Save root P010 candidate commit')]
v['nextTasks'].append('P010 UI/native input target selector and actual HTTP/390px/reload paths remain gated; implement after source-contract findings are resolved. Do not claim P91 available from fixture-only success.')
v['next']=v['nextTasks'];v['updatedAt']=datetime.datetime.now(datetime.timezone.utc).isoformat();p.write_text(json.dumps(v,indent=2)+'\n')
print(json.dumps({'P010Commit':commit,'state':'REVIEW','tests':976,'pendingWorkers':3}))
