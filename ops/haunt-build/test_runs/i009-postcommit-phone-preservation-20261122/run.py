from pathlib import Path
import datetime, hashlib, json, shutil, subprocess, sys
sys.stdout.reconfigure(encoding='utf-8')
ROOT = Path(__file__).resolve().parents[4]
OUT = Path(__file__).resolve().parent
RUNS = ROOT / 'ops/haunt-build/test_runs'
before = json.loads((OUT/'before-hashes.json').read_text())
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
assert all(sha(RUNS/rel)==digest for rel,digest in before.items()), 'Phone evidence changed before owned rerun'
files = ['profession-programmer.browser.test.cjs','profession-tracking.browser.test.cjs','profession-warning.browser.test.cjs','scenario-limits.browser.test.cjs','spatial-items.browser.test.cjs','player-support-items.browser.test.cjs','profession-fisherman.browser.test.cjs','queen-vent.browser.test.cjs','garment-ward.browser.test.cjs']
cmd = ['node','ops/haunt-build/run-checks.cjs','garment-commit-phone','node','--test','--test-concurrency=1','--test-reporter=tap',*['gameplay-dev/minotaur-scene/sandbox/content/'+name for name in files]]
label = sys.argv[1] if len(sys.argv) > 1 else 'garment-commit-phone'
cmd[2] = label
result = None
try:
    result = subprocess.run(cmd,cwd=ROOT,capture_output=True)
    (OUT/(label+'-runner-output.txt')).write_bytes(result.stdout+result.stderr)
    print(result.stdout.decode(errors='replace')[-1600:],flush=True)
finally:
    after={}
    for rel,digest in before.items():
        p=RUNS/rel
        if p.exists():
            dest=OUT/'after'/label/rel;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(p,dest);after[rel]=sha(p)
        original=OUT/'before'/rel
        assert sha(original)==digest,rel
        shutil.copy2(original,p)
    restored=all(sha(RUNS/rel)==digest for rel,digest in before.items())
    receipt={'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'command':cmd,'exitCode':result.returncode if result else None,'preservedEvidenceFiles':len(before),'restoredExactly':restored,'before':before,'after':after}
    (OUT/(label+'-preservation.json')).write_text(json.dumps(receipt,indent=2)+'\n')
    print('Preserved and restored',len(before),'historical phone artifacts; exact:',restored,flush=True)
    assert restored
if result:sys.exit(result.returncode)
