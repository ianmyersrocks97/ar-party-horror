from pathlib import Path
import json,subprocess,sys
r=Path('D:/AR-Party-Horror')
p=r/'ops/haunt-build/test_runs/p008-commit-preparation-20261122'
cmd=json.loads((p/'postcommit-semantic-command.json').read_text())['command']
result=subprocess.run(cmd,cwd=r,capture_output=True)
(p/'postcommit-semantic-driver.log').write_bytes(result.stdout+result.stderr)
print(result.stdout.decode(errors='replace')[-1500:])
sys.exit(result.returncode)
