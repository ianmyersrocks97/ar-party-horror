import datetime,hashlib,json,re,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[4];OUT=Path(__file__).parent
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
files=subprocess.check_output(['git','ls-files','--','gameplay-dev/minotaur-scene/*.test.cjs'],cwd=ROOT,text=True).splitlines()
files=sorted(p for p in files if 'browser' not in p)
sources=subprocess.check_output(['git','ls-files','--','gameplay-dev/minotaur-scene'],cwd=ROOT,text=True).splitlines()
before={p:sha(ROOT/p) for p in sources if Path(p).suffix in ['.cjs','.json','.mjs','.html']}
(OUT/'candidate-v2-before.json').write_text(json.dumps(before,indent=2)+'\n')
cmd=['node','--test','--test-reporter=tap','--test-concurrency=1',*files]
started=datetime.datetime.now(datetime.timezone.utc).isoformat()
with (OUT/'server-regression-v2.tap').open('wb') as log:code=subprocess.run(cmd,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT).returncode
raw=(OUT/'server-regression-v2.tap').read_text(encoding='utf-8',errors='replace')
counts={k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|cancelled|skipped) (\d+)\s*$',raw,re.M)}
changed=[p for p,v in before.items() if sha(ROOT/p)!=v]
r={'command':cmd,'cwd':str(ROOT),'startedAt':started,'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exitCode':code,'counts':counts,'logSha256':sha(OUT/'server-regression-v2.tap'),'changedDuringRun':changed,'passed':code==0 and counts.get('fail')==0 and not changed,'scope':'Server regression after four P010 contract repairs; no H011 active-author, browser or physical device coverage.'}
(OUT/'server-regression-v2-result.json').write_text(json.dumps(r,indent=2)+'\n')
print(json.dumps({k:v for k,v in r.items() if k!='command'}),flush=True)
raise SystemExit(0 if r['passed'] else 1)
