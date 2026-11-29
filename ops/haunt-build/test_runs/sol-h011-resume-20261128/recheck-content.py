import pathlib,subprocess,hashlib,json,datetime,re
R=pathlib.Path('C:/AR-Party-Horror');O=R/'ops/haunt-build/test_runs/sol-h011-resume-20261128';P=R/'ops/haunt-build/reviews/sol-h011-resume-source-contract-20261128.json'
h=lambda p:hashlib.sha256(p.read_bytes()).hexdigest();inputs=json.loads((O/'input-hashes-after.json').read_text());before={p:h(R/p)for p in inputs}
args=['node','--test','gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-ritual.test.cjs','gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-runtime.test.cjs','gameplay-dev/minotaur-scene/sandbox/content/profession-event-hooks.test.cjs','gameplay-dev/minotaur-scene/sandbox/content/robot-haunts.test.cjs']
start=datetime.datetime.now(datetime.timezone.utc).isoformat();p=subprocess.run(args,cwd=R,capture_output=True,text=True,encoding='utf-8',errors='replace');s=p.stdout+p.stderr;(O/'content-owner-change-recheck.log').write_text(s,encoding='utf-8');after={p:h(R/p)for p in inputs}
counts={k:int(re.search(r'\b'+k+r' (\d+)',s).group(1)) for k in ['tests','pass','fail','cancelled','skipped']if re.search(r'\b'+k+r' (\d+)',s)}
meta={'argv':args,'cwd':str(R),'startedAt':start,'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exitCode':p.returncode,'counts':counts,'logSha256':h(O/'content-owner-change-recheck.log'),'inputHashesBefore':before,'inputHashesAfter':after,'changedDuringCheck':[k for k in before if before[k]!=after[k]],'reason':'One scoped rerun after independently observed concurrent root runtime/world-runtime changes; no polling.'}
(O/'content-owner-change-recheck.command.json').write_text(json.dumps(meta,indent=2),encoding='utf-8')
d=json.loads(P.read_text(encoding='utf-8'));d['ownerChangeRecheck']={k:v for k,v in meta.items()if not k.startswith('inputHashes')};d['ownerChangeRecheck']['hashEvidence']='ops/haunt-build/test_runs/sol-h011-resume-20261128/content-owner-change-recheck.command.json';P.write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
print(json.dumps({k:v for k,v in meta.items()if not k.startswith('inputHashes')},indent=2))
if p.returncode:print(s[-6000:])
outputs=[P]+[p for p in O.rglob('*')if p.is_file()and p.name!='artifact-hashes.json'];(O/'artifact-hashes.json').write_text(json.dumps({p.relative_to(R).as_posix():h(p)for p in outputs},indent=2),encoding='utf-8')
