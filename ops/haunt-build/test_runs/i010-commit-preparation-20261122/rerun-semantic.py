from pathlib import Path
import hashlib,json,subprocess,sys
ROOT=Path('D:/AR-Party-Horror');OUT=Path(__file__).resolve().parent
receipt=json.loads((ROOT/'ops/haunt-build/reviews/root-crossing-ward-crossing-repair.json').read_text(encoding='utf-8-sig'))
for p,h in receipt['sourceHashes'].items():
 assert hashlib.sha256((ROOT/p).read_bytes()).hexdigest()==h,p
 assert hashlib.sha256(subprocess.check_output(['git','show','HEAD:'+p],cwd=ROOT)).hexdigest()==h,p
cmd=['node','--test','--test-reporter=tap','gameplay-dev/minotaur-scene/sandbox/content/player-support-runtime.test.cjs']
r=subprocess.run(cmd,cwd=ROOT,capture_output=True);p=OUT/'migration-repeat.tap';assert not p.exists();p.write_bytes(r.stdout+r.stderr);print('Unchanged migration repeat:',r.returncode,flush=True);assert r.returncode==0
tracked=subprocess.check_output(['git','ls-files','gameplay-dev/minotaur-scene/sandbox/content'],cwd=ROOT,text=True).splitlines()
files=sorted(p for p in tracked if p.endswith('.test.cjs') and 'browser' not in Path(p).name)
cmd=['node','ops/haunt-build/run-checks.cjs','crossing-commit-semantic-repeat','node','--test','--test-concurrency=1','--test-reporter=tap',*files]
(OUT/'semantic-repeat-command.json').write_text(json.dumps({'command':cmd,'files':len(files),'reason':'First actual committed run had sole Windows EPERM temp-file rename,779/780; originalfailure preserved. Repeat focused unchanged pass before repeatingfull.'},indent=2)+'\n')
r=subprocess.run(cmd,cwd=ROOT,capture_output=True);(OUT/'semantic-repeat-driver.log').write_bytes(r.stdout+r.stderr);print(r.stdout.decode(errors='replace')[-2000:]);sys.exit(r.returncode)
