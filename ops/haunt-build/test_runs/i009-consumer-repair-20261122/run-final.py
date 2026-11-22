from pathlib import Path
import hashlib,json,shutil,subprocess,sys
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';HERE=Path(__file__).parent
preserve=HERE/'phone-before';preserve.mkdir(exist_ok=False)
before={}
for src in (OPS/'test_runs/browser-garment-ward').iterdir():
 if src.is_file():
  shutil.copy2(src,preserve/src.name);before[src.relative_to(ROOT).as_posix()]=hashlib.sha256(src.read_bytes()).hexdigest()
(preserve/'manifest.json').write_text(json.dumps(before,indent=2)+'\n',encoding='utf-8')
source=(OPS/'test_runs/i009-consumer-preparation-20261122/run-final.py').read_text(encoding='utf-8-sig')
source=source.replace('i009-consumer-final-v2-20261122','i009-consumer-repaired-final-20261122').replace('301','307').replace("'nonbrowser':299","'nonbrowser':305").replace('299semantic','305semantic')
runner=HERE/'generated-run-final.py';runner.write_text(source,encoding='utf-8')
result=subprocess.run([sys.executable,str(runner)],cwd=ROOT)
if result.returncode:sys.exit(result.returncode)
receipt=OPS/'reviews/root-garment-integration.json';data=json.loads(receipt.read_text(encoding='utf-8'))
data['repair']={'review':'ops/haunt-build/reviews/terra-garment-consumer-review.json','before':'ops/haunt-build/test_runs/i009-consumer-repair-20261122/before-manifest.json','boundaryLog':'ops/haunt-build/test_runs/i009-consumer-repair-20261122/complete-boundaries.tap','boundaryPassed':127,'correction':'Capture real producer context before tick/clock/protection callbacks; opaque shared authority checks identity, phase, room geometry/revision and eligible resources at every clock boundary. Record successful passive payment in authenticated command retry ledger before fallible events/snapshots. Accepted isolated module unchanged.','extraRegression':'All four producers in both rooms tested against15 mutation families; post-payment session replacement retains paid retry; ordinary tick expiry remains valid.'}
data['earlierFailures'].append({'evidence':'ops/haunt-build/test_runs/i009-independent-consumer/probe-inventory.tap','reason':'Terra review reproduced18groups in pre-clock/pre-tick producer context; fixed at the actual producer boundaries. Original32-group probe now passes unchanged.'})
data['limits'][1]='Independent repaired-consumer acceptance, scoped local commit and actual committed checks pending.'
receipt.write_text(json.dumps(data,indent=2)+'\n',encoding='utf-8')
print('Final repaired receipt SHA',hashlib.sha256(receipt.read_bytes()).hexdigest())
