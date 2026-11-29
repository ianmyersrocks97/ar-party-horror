import datetime,hashlib,json,re,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[4];OUT=Path(__file__).parent
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
files=subprocess.check_output(['git','ls-files','--','gameplay-dev/minotaur-scene/*.test.cjs'],cwd=ROOT,text=True).splitlines()
files=[f for f in files if 'browser' not in f]
files.append('gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader-runtime.test.cjs')
files=sorted(set(files))
sources=subprocess.check_output(['git','ls-files','--','gameplay-dev/minotaur-scene'],cwd=ROOT,text=True).splitlines()
sources=[p for p in sources if Path(p).suffix in ['.cjs','.json','.mjs','.html']]
sources+=['gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader-runtime.cjs','gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader-runtime.test.cjs']
before={p:sha(ROOT/p) for p in sources}
cmd=['node','--test','--test-reporter=tap','--test-concurrency=1',*files]
started=datetime.datetime.now(datetime.timezone.utc).isoformat()
(OUT/'candidate-before.json').write_text(json.dumps(before,indent=2)+'\n')
with (OUT/'candidate-server.tap').open('wb') as log:
 code=subprocess.run(cmd,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT).returncode
changed=[p for p,v in before.items() if sha(ROOT/p)!=v]
raw=(OUT/'candidate-server.tap').read_text(encoding='utf-8',errors='replace')
counts={k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|cancelled|skipped) (\d+)\s*$',raw,re.M)}
result={'command':cmd,'cwd':str(ROOT),'baseCommit':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'startedAt':started,'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exitCode':code,'counts':counts,'logSha256':sha(OUT/'candidate-server.tap'),'sourceHashes':'candidate-before.json','changedDuringRun':changed,'passed':code==0 and counts.get('fail')==0 and not changed,'scope':'Existing tracked server suite plus P010 gated fixture and now-tracked I011 module. No active H011 source, browser, native or physical-device coverage.'}
(OUT/'candidate-server-result.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps({k:v for k,v in result.items() if k!='command'}),flush=True)
raise SystemExit(0 if result['passed'] else 1)
