from pathlib import Path
import json,hashlib,subprocess,sys,datetime
ROOT=Path('D:/AR-Party-Horror');OUT=Path(__file__).resolve().parent;C=ROOT/'gameplay-dev/minotaur-scene/sandbox/content'
label=sys.argv[1] if len(sys.argv)>1 else 'focused'
files=['crossing-ward-runtime.test.cjs','crossing-ward-items.test.cjs','world-runtime.test.cjs','world-integration.test.cjs','garment-ward-runtime.test.cjs','spatial-items-runtime.test.cjs','storage.test.cjs','runtime.test.cjs','http.test.cjs','roster-http.test.cjs','player-support-runtime.test.cjs','status-cleanse-runtime.test.cjs','truth-reveal-runtime.test.cjs','support-items.test.cjs'] if label.startswith('focused') else ['crossing-ward.browser.test.cjs']
watched=[p for p in C.iterdir() if p.is_file() and p.suffix in ['.cjs','.mjs','.json','.html','.css'] and not p.name.startswith(('dracula-','profession-faith-','profession-therapist'))]
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
before={p.relative_to(ROOT).as_posix():sha(p) for p in watched}
cmd=['node','--test','--test-concurrency=1','--test-reporter=tap',*[str((C/f).relative_to(ROOT)).replace('\\','/') for f in files]]
started=datetime.datetime.now(datetime.timezone.utc).isoformat();result=subprocess.run(cmd,cwd=ROOT,capture_output=True)
log=OUT/(label+'.tap');log.write_bytes(result.stdout+result.stderr)
changed=[p for p,h in before.items() if sha(ROOT/p)!=h]
(OUT/(label+'-result.json')).write_text(json.dumps({'startedAt':started,'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'command':cmd,'exitCode':result.returncode,'sourceHashes':before,'sourceChanges':changed,'logSha256':sha(log)},indent=2)+'\n')
print(result.stdout.decode(errors='replace')[-2600:]);print('sourceChanges',changed);sys.exit(result.returncode or bool(changed))
