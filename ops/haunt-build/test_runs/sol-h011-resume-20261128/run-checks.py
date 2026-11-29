import sys,pathlib,json,subprocess,datetime,hashlib,re
sys.path.insert(0,str(pathlib.Path('ops/haunt-build/test_runs/sol-h011-resume-20261128').resolve()))
from audit import ROOT,OUT
jobs=[('minotaur-attack-regression',['node','--test','gameplay-dev/minotaur/haunt-p1.test.js']),('content-reconciliation-regression',['node','--test','gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-ritual.test.cjs','gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-runtime.test.cjs','gameplay-dev/minotaur-scene/sandbox/content/profession-event-hooks.test.cjs','gameplay-dev/minotaur-scene/sandbox/content/robot-haunts.test.cjs']),('reconciliation-probe',['node','ops/haunt-build/test_runs/sol-h011-resume-20261128/reconciliation-probe.cjs'])]
summary=[]
for name,args in jobs:
 start=datetime.datetime.now(datetime.timezone.utc).isoformat();p=subprocess.run(args,cwd=ROOT,capture_output=True,text=True,encoding='utf-8',errors='replace');s=p.stdout+p.stderr
 (OUT/(name+'.log')).write_text(s,encoding='utf-8');meta={'argv':args,'cwd':str(ROOT),'startedAt':start,'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exitCode':p.returncode,'logSha256':hashlib.sha256(s.encode()).hexdigest(),'summary':re.findall(r'^# (?:tests|pass|fail|cancelled|skipped|duration_ms) .*$',s,re.M)}
 (OUT/(name+'.command.json')).write_text(json.dumps(meta,indent=2));summary.append(meta);print(json.dumps(meta));
 if p.returncode:print(s[-5000:])
(OUT/'checks.json').write_text(json.dumps(summary,indent=2))
