from pathlib import Path
import datetime, hashlib, json, subprocess, sys
sys.stdout.reconfigure(encoding='utf-8')
root=Path('D:/AR-Party-Horror'); out=Path(__file__).resolve().parent
label='garment-repair-commit-semantic'
receipt=json.loads((root/'ops/haunt-build/reviews/root-garment-projection-repair.json').read_text(encoding='utf-8-sig'))
for p,h in receipt['sourceHashes'].items():
    assert hashlib.sha256((root/p).read_bytes()).hexdigest()==h,p
    assert hashlib.sha256(subprocess.check_output(['git','show','HEAD:'+p],cwd=root)).hexdigest()==h,p
tracked=subprocess.check_output(['git','ls-files','gameplay-dev/minotaur-scene/sandbox/content'],cwd=root,text=True).splitlines()
files=[p for p in tracked if p.endswith('.test.cjs') and 'browser' not in Path(p).name]
cmd=['node','ops/haunt-build/run-checks.cjs',label,'node','--test','--test-concurrency=1','--test-reporter=tap',*sorted(files)]
(out/(label+'-command.json')).write_text(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'command':cmd,'files':len(files)},indent=2)+'\n')
result=subprocess.run(cmd,cwd=root,capture_output=True)
(out/(label+'-driver.log')).write_bytes(result.stdout+result.stderr)
print(result.stdout.decode(errors='replace')[-1800:],flush=True)
sys.exit(result.returncode)
