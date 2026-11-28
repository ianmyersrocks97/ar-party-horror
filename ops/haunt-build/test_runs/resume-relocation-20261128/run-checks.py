from pathlib import Path
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parents[4]
OUT = Path(__file__).resolve().parent
NATIVE = Path('C:/haunt-work/native-p2')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None


def tracked(root, *paths):
    return subprocess.check_output(['git', 'ls-files', '-z', '--', *paths], cwd=root).decode().rstrip('\0').split('\0')


def run(label, command, cwd, env=None, **kwargs):
    started = datetime.datetime.now(datetime.timezone.utc).isoformat()
    with (OUT / (label + '.log')).open('wb') as log:
        proc = subprocess.Popen(command, cwd=cwd, env=env, stdout=log, stderr=subprocess.STDOUT, **kwargs)
        timed_out = False
        try:
            code = proc.wait(timeout=300)
        except subprocess.TimeoutExpired:
            timed_out = True
            subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], capture_output=True)
            code = proc.wait(timeout=30)
    raw = (OUT / (label + '.log')).read_text(encoding='utf-8', errors='replace')
    counts = {key: int(value) for key, value in re.findall(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\s*$', raw, re.M)}
    result = {'label': label, 'command': command, 'cwd': str(cwd), 'startedAt': started, 'finishedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'exitCode': code, 'timedOut': timed_out, 'counts': counts, 'logSha256': sha(OUT / (label + '.log'))}
    print(json.dumps(result), flush=True)
    return result


watched = [p for p in tracked(ROOT, 'gameplay-dev/minotaur', 'gameplay-dev/minotaur-scene/sandbox/content') if Path(p).suffix in ('.js', '.cjs', '.json', '.html')]
before = {p: sha(ROOT / p) for p in watched}
native_before = {p: sha(NATIVE / p) for p in tracked(NATIVE, 'host/src', 'host/package.json', 'host/package-lock.json', 'host/tsconfig.json')}
(OUT / 'source-before.json').write_text(json.dumps({'simulator': before, 'nativeHost': native_before}, indent=2) + '\n')
historical = ROOT / 'ops/haunt-build/test_runs/minotaur-full-haunt'
old = {p.relative_to(historical): p.read_bytes() for p in historical.rglob('*') if p.is_file()}
for rel, data in old.items():
    target = OUT / 'prior-replays' / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)

results = []
try:
    tests = tracked(ROOT, 'gameplay-dev/minotaur/*.test.js')
    results.append(run('minotaur', ['node', '--test', '--test-concurrency=1', '--test-reporter=tap', *tests], ROOT))
finally:
    for p in historical.rglob('*'):
        if p.is_file():
            target = OUT / 'fresh-replays' / p.relative_to(historical)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(p, target)
    for rel, data in old.items():
        (historical / rel).write_bytes(data)

results.append(run('native-host-typecheck', ['node', 'host/node_modules/typescript/bin/tsc', '--project', 'host/tsconfig.json', '--noEmit', '--incremental', 'false'], NATIVE))

# Execute the real batch launcher with a harmless node substitute, from another drive.
# This checks its path/arguments without starting the persistent 3220 service.
stub = OUT / 'launcher-probe'
stub.mkdir(exist_ok=True)
(stub / 'node.cmd').write_bytes(b'@echo off\r\necho PROBE_CWD=%CD%\r\necho PROBE_ARGS=%*\r\nexit /b 0\r\n')
probe_env = dict(os.environ, PATH=str(stub) + os.pathsep + os.environ['PATH'])
probe = run('launcher-path', ['cmd.exe', '/d', '/c', str(ROOT / 'Start Minotaur Haunt.cmd')], Path('D:/'), env=probe_env, stdin=subprocess.DEVNULL)
probe_raw = (OUT / 'launcher-path.log').read_text()
probe['pathVerified'] = 'PROBE_CWD=' + str(ROOT / 'gameplay-dev/minotaur') in probe_raw and 'PROBE_ARGS=server.js' in probe_raw
results.append(probe)

protected = json.loads((OUT / 'before.json').read_text())['protectedHashes']
source_changes = [p for p, value in before.items() if sha(ROOT / p) != value]
native_changes = [p for p, value in native_before.items() if sha(NATIVE / p) != value]
unrelated_changes = [p for p, value in protected.items() if sha(ROOT / p) != value]
restored = all((historical / rel).read_bytes() == data for rel, data in old.items())
apk = ROOT / 'builds/android/haunt-p2-v8-32e0a10.apk'
apk_ok = sha(apk) == 'f9b8137b99ef422c28ca760a7ce77860f5fa5bbce0f36a4672a9a23eebe1ac01'
summary = {'results': results, 'sourceChanges': source_changes, 'nativeSourceChanges': native_changes, 'unrelatedChanges': unrelated_changes, 'historicalReplayFilesRestored': len(old) if restored else False, 'apk': {'path': str(apk), 'sha256': sha(apk), 'matchesCheckpoint': apk_ok}, 'physicalDeviceVerification': 'NOT_RUN', 'nativeAcceptance': False, 'persistentServicesStarted': False}
summary['passed'] = all(r['exitCode'] == 0 and not r['timedOut'] for r in results) and probe['pathVerified'] and results[0]['counts'].get('pass') == 141 and results[0]['counts'].get('fail') == 0 and not source_changes and not native_changes and not unrelated_changes and restored and apk_ok
(OUT / 'result.json').write_text(json.dumps(summary, indent=2) + '\n')
print(json.dumps({'passed': summary['passed'], 'result': str(OUT / 'result.json')}), flush=True)
raise SystemExit(0 if summary['passed'] else 1)
