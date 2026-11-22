from pathlib import Path
import datetime, hashlib, json, subprocess, sys
sys.stdout.reconfigure(encoding='utf-8')
root = Path('D:/AR-Party-Horror')
out = Path(__file__).resolve().parent
label = sys.argv[1] if len(sys.argv) > 1 else 'queen-candidate-semantic'
receipt = json.loads((root/'ops/haunt-build/reviews/root-queen-integration.json').read_text(encoding='utf-8-sig'))
changed = [p for p, h in receipt['sourceHashes'].items() if hashlib.sha256((root/p).read_bytes()).hexdigest() != h]
assert not changed, changed
tracked = subprocess.check_output(['git','ls-files','gameplay-dev/minotaur-scene/sandbox/content'],cwd=root,text=True).splitlines()
files = [p for p in tracked if p.endswith('.test.cjs') and 'browser' not in Path(p).name]
for name in ['queen-vent-ward.test.cjs','queen-vent-runtime.test.cjs','queen-vent-consumer.test.cjs']:
    p = 'gameplay-dev/minotaur-scene/sandbox/content/' + name
    if p not in files: files.append(p)
cmd = ['node','ops/haunt-build/run-checks.cjs',label,'node','--test','--test-concurrency=1','--test-reporter=tap',*sorted(files)]
(out/(label+'-command.json')).write_text(json.dumps({'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'command':cmd,'files':len(files)},indent=2)+'\n')
result = subprocess.run(cmd,cwd=root,capture_output=True)
(out/(label+'-driver.log')).write_bytes(result.stdout+result.stderr)
print(result.stdout.decode(errors='replace')[-1800:],flush=True)
sys.exit(result.returncode)
