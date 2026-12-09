import os, json, hashlib, subprocess, datetime, pathlib, re, shutil
ROOT = pathlib.Path('C:/AR-Party-Horror')
OUT = ROOT / 'ops/haunt-build/test_runs/sol-i011-native-adapter-review-20261129'
OUT.mkdir(parents=True, exist_ok=True)
TMP = OUT / 'tmp'
TMP.mkdir(exist_ok=True)
ENV = dict(os.environ, TEMP=str(TMP), TMP=str(TMP), TMPDIR=str(TMP))
def digest(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def write(name, data): (OUT/name).write_text(json.dumps(data, indent=2)+'\n', encoding='utf-8')
report = ROOT/'ops/haunt-build/reviews/root-i011-native-adapter-20261129.json'
candidate = json.loads((ROOT/'ops/haunt-build/test_runs/i011-native-adapter-20261129/candidate.json').read_text(encoding='utf-8-sig'))
expected = {**candidate['candidateHashes'], **candidate['unchangedCoreHashes']}
expected[str(report.relative_to(ROOT)).replace('\\','/')] = candidate['reportSha256']
root_report = json.loads(report.read_text(encoding='utf-8-sig'))
for key in ('sourceContract', 'existingModuleReview'):
    expected[root_report[key]['path']] = root_report[key]['sha256']
for p in ['gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs','gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs','gameplay-dev/minotaur-scene/sandbox/content/world-runtime.cjs','gameplay-dev/minotaur-scene/sandbox/content/storage.cjs','gameplay-dev/minotaur-scene/sandbox/contract.cjs','ops/haunt-build/test_runs/i011-native-adapter-20261129/candidate.json','ops/haunt-build/test_runs/i011-native-adapter-20261129/routing.json']:
    expected.setdefault(p,digest(ROOT/p))
for p in (ROOT/'ops/haunt-build/test_runs/sol-i011-residual-recheck-20261129').glob('*'):
    if p.is_file(): expected[str(p.relative_to(ROOT)).replace('\\','/')] = digest(p)
def integrity(): return {p:{'expected':v,'actual':digest(ROOT/p),'matches':digest(ROOT/p)==v} for p,v in expected.items()}
if __name__ == '__main__':
    import sys
    mode=sys.argv[1]
    if mode=='before':
        manifest=integrity(); write('inputs-before.json',manifest)
        assert all(x['matches'] for x in manifest.values()), 'frozen mismatch'
        for p in expected:
            if p.startswith('gameplay-dev/') and p.endswith(('monster-control-runtime.cjs','monster-control-runtime.test.cjs','monster-control-items.cjs','monster-control-items.json','monster-control-items.test.cjs')):
                blob=subprocess.run(['git','show','f8a0911520907b55460324bfbf1aa8947e9de965:'+p],cwd=ROOT,capture_output=True,check=True).stdout
                assert hashlib.sha256(blob).hexdigest()==expected[p], p+' commit mismatch'
        write('workspace.json',{'cwd':str(ROOT),'branch':subprocess.check_output(['git','branch','--show-current'],cwd=ROOT,text=True).strip(),'head':subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip(),'candidate':'f8a0911520907b55460324bfbf1aa8947e9de965','frozenCommitBlobsMatch':True})
    elif mode=='after':
        # Reuse the original expectation snapshot, including unchanged dependencies.
        before=json.loads((OUT/'inputs-before.json').read_text())
        write('inputs-after.json',{p:{'expected':x['expected'],'actual':digest(ROOT/p),'matches':digest(ROOT/p)==x['expected']} for p,x in before.items()})
    elif mode=='test':
        label=sys.argv[2]; args=[shutil.which('node'),'--test','--test-reporter=tap',*sys.argv[3:]]
        started=datetime.datetime.now(datetime.timezone.utc).isoformat()
        run=subprocess.run(args,cwd=ROOT,env=ENV,capture_output=True)
        log=OUT/(label+'.tap'); log.write_bytes(run.stdout+run.stderr)
        tap=log.read_text(encoding='utf-8',errors='replace')
        counts={k:int(v) for k,v in re.findall(r'^# (tests|pass|fail|skipped|cancelled) (\d+)',tap,re.M)}
        result={'command':args,'cwd':str(ROOT),'TEMP':str(TMP),'TMP':str(TMP),'startedAt':started,'finishedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'exitCode':run.returncode,'counts':counts,'log':str(log.relative_to(ROOT)).replace('\\','/'),'sha256':digest(log)}
        write(label+'-command.json',result); print(json.dumps(result)); print(tap[-3500:])
