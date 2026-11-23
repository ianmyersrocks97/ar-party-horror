from pathlib import Path
import datetime,hashlib,json,subprocess,importlib.util
ROOT=Path('D:/AR-Party-Horror'); OPS=ROOT/'ops/haunt-build'; OUT=Path(__file__).resolve().parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
def read(p):return json.loads(p.read_text(encoding='utf-8-sig'))
def write(p,d):p.write_text(json.dumps(d,indent=2)+'\n',encoding='utf-8')
at=datetime.datetime.now(datetime.timezone.utc).isoformat()
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip();assert head=='591ab7ae9226940f48780786426a901da78760bd'
checks=[]
for label,n,scope in [('queen-commit-semantic',689,'All committed content nonbrowser tests; isolated unimported D56/Therapist excluded'),('queen-commit-phone',18,'Both390px room layouts: Queen and existing Fisherman, support, spatial, Programmer, Hunter, Tattoo and scenario-limit browser journeys; emulated phone')]:
    folder=max((OPS/'test_runs').glob(label+'-*'),key=lambda p:p.stat().st_mtime);p=folder/'result.json';d=read(p)
    assert d['commit']==head and d['status']=='PASS' and d['sourceChanges']==[],str(p)
    raw=(folder/'command.log').read_bytes();log=raw.decode('utf-16' if raw.startswith(b'\xff\xfe') else 'utf-8-sig')
    assert '# pass '+str(n) in log and '# fail 0' in log,str(p)
    checks.append({'scope':scope,'tests':n,'passed':n,'failed':0,'evidence':p.relative_to(ROOT).as_posix(),'sha256':sha(p),'sourceChanges':[],'commit':head})
preservation=OPS/'test_runs/h009-postcommit-phone-preservation-20261122/queen-commit-phone-preservation.json';d=read(preservation)
assert d['restoredExactly'] and d['preservedEvidenceFiles']==232
for p,h in read(OUT/'unrelated-before.json').items():assert (sha(ROOT/p) if (ROOT/p).exists() else None)==h,p
receipt_path=OPS/'reviews/root-queen-integration.json';receipt=read(receipt_path)
for p,h in receipt['sourceHashes'].items():
    assert sha(ROOT/p)==h,p
    assert hashlib.sha256(subprocess.check_output(['git','show','HEAD:'+p],cwd=ROOT)).hexdigest()==h,p
receipt.update(at=at,status='LOCAL_COMMIT_VERIFIED_SCOPED_QUEEN_VENT',commit=head,actualCommittedChecks=checks,evidencePreservation=preservation.relative_to(ROOT).as_posix())
receipt['limits'][0]='Final source bytes accepted by Sol201/201; actual committed689/689 regression and18/18 emulated phone checks passed with unchanged sources. Earlier runs remain historical at recorded hashes.'
receipt['phone']['finalCommittedEvidence']=checks[1]['evidence']
write(receipt_path,receipt)
candidate={'schema':'haunt-local-candidate-receipt/1','at':at,'workspace':str(ROOT),'branch':'build/haunt-full-roster-20261121','commit':head,'previousCommit':'9f66ad825ebefaf6e9d3cb397d92e442134805b0','scope':'H009 Queen paid vent-only consumer; no later phase completion','registry':{'itemTypes':77,'placements':104,'professions':38,'finaleSlices':12},'review':'ops/haunt-build/reviews/sol-queen-architecture-retest.json','reviewSha256':'da1c2e09d0adcdc7eb23a12ea83526bcd3da9e44124f15f7519bd1b06e74fd27','actualCommittedChecks':checks,'integrationReceipt':receipt_path.relative_to(ROOT).as_posix(),'evidencePreservation':preservation.relative_to(ROOT).as_posix(),'limits':['Grok ENV_BLOCKED;0 SYSTEM_VERIFIED; registry does not mint per-entry proof.','No persistent preview restart, push, public release or physical-phone verification.']}
write(OPS/'candidate-commit-receipt.json',candidate)
continuation=read(OPS/'continuation.json');continuation['updatedAt']=at;continuation['lastBrowserEvidence']=checks[1]['evidence']
continuation['next']=['Integrate accepted I009 D56 into actual typed curse producers, private projection, save and phone paths.','Author isolated H010 Dracula mirror ritual and I010 D203/D259 crossing wards from sealed source contracts, then independent review.','P009 Therapist isolated T1/T2 accepted48/48; actual trusted campaign breather-entry consumer pending. Continue other eligible roster work.']
continuation['activeWorkers']={'root':'D56 consumer integration after verified Queen commit','Terra':'H010 isolated Dracula author','Luna':'I010 isolated crossing ward author','Sol':'Independent source/runtime review as authors freeze'}
for check in checks:
    if not any(x.get('evidence')==check['evidence'] for x in continuation['verifiedRuns']):continuation['verifiedRuns'].append(check)
write(OPS/'continuation.json',continuation)
progress=OPS/'progress.md';old=progress.read_text(encoding='utf-8-sig');line=f'Current {at}: local Queen candidate591ab7a passed689 committed regression and18 emulated phone checks with unchanged sources; Sol201/201 scoped acceptance.232 historical phone artifacts restored exactly. Registry77types/104placements/38professions/12finale slices. D56 actual consumer next, H010/I010 isolated authors active.0 SYSTEM_VERIFIED; no persistent activation/push/physical-phone claim.'
progress.write_text('# HAUNT full-roster local build\n\n'+line+'\n\n'+old.removeprefix('# HAUNT full-roster local build').lstrip(),encoding='utf-8')
spec=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);db=m.connect()
m.transition(db,'H-008-web-runtime-guards','REVIEW',owner='root:H009',reason='Scoped Queen local commit591ab7a verified689+18 and Sol201. Grok ENV_BLOCKED; no whole-haunt or formal promotion.',evidence=[receipt_path.relative_to(ROOT).as_posix(),candidate['review'],*[x['evidence'] for x in checks]])
m.audit(db);m.export(db)
print(json.dumps({'commit':head,'checks':checks,'preserved':232,'queue':'REVIEW','unrelatedUnchanged':True}))
