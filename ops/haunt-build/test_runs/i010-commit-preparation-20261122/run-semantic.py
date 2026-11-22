from pathlib import Path
import json,hashlib,subprocess,sys
ROOT=Path('D:/AR-Party-Horror');OUT=Path(__file__).resolve().parent
receipt=json.loads((ROOT/'ops/haunt-build/reviews/root-crossing-ward-crossing-repair.json').read_text(encoding='utf-8-sig'))
for p,h in receipt['sourceHashes'].items():
 assert hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==h,p
 assert hashlib.sha256(subprocess.check_output(['git','show','HEAD:'+p],cwd=ROOT)).hexdigest()==h,p
tracked=subprocess.check_output(['git','ls-files','gameplay-dev/minotaur-scene/sandbox/content'],cwd=ROOT,text=True).splitlines()
files=sorted(p for p in tracked if p.endswith('.test.cjs') and 'browser' not in Path(p).name)
cmd=['node','ops/haunt-build/run-checks.cjs','crossing-commit-semantic','node','--test','--test-concurrency=1','--test-reporter=tap',*files]
(OUT/'semantic-command.json').write_text(json.dumps({'command':cmd,'files':len(files)},indent=2)+'\n')
r=subprocess.run(cmd,cwd=ROOT,capture_output=True);(OUT/'semantic-driver.log').write_bytes(r.stdout+r.stderr);print(r.stdout.decode(errors='replace')[-2000:]);sys.exit(r.returncode)
