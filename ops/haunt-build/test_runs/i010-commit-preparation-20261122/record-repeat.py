from pathlib import Path
import json,hashlib
HERE=Path(__file__).resolve().parent
script=(HERE/'record.py').read_text().replace("('crossing-commit-semantic',780)","('crossing-commit-semantic-repeat',780)")
exec(compile(script,str(HERE/'record.py'),'exec'))
p=Path('D:/AR-Party-Horror/ops/haunt-build/reviews/root-crossing-ward-commit.json');r=json.loads(p.read_text())
failure=Path('D:/AR-Party-Horror/ops/haunt-build/test_runs/crossing-commit-semantic-cHhsGq/result.json')
r['priorCommittedRun']={'path':'ops/haunt-build/test_runs/crossing-commit-semantic-cHhsGq/result.json','sha256':hashlib.sha256(failure.read_bytes()).hexdigest(),'passed':779,'failed':1,'reason':'Windows EPERM renaming a unique test temp file in old layout migration. Source unchanged. Same focused suite and full780 suite passed unchanged on repeat; original failure preserved.'}
p.write_text(json.dumps(r,indent=2)+'\n');print('Final receipt SHA256',hashlib.sha256(p.read_bytes()).hexdigest())
