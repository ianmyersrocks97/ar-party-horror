import datetime, hashlib, json, pathlib, sys
home = pathlib.Path(__file__).resolve().parent
root = home.parent.parent
seal = home / sys.argv[1]
manifest = json.loads((seal/'source-manifest.json').read_text('utf-8'))
baseline = json.loads((home/'baseline-manifest.json').read_text('utf-8'))
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
owned = {x['path'] for x in manifest['files']}
drift = [x['path'] for x in manifest['files'] if sha(root/x['path']) != x['sha256'] or sha(seal/'source'/x['path']) != x['sha256']]
protected = [x for x in baseline['files'] if x['path'] not in owned]
protected_drift = [x['path'] for x in protected if sha(root/x['path']) != x['sha256']]
inputs = json.loads((home/'intake-input-hashes.json').read_text('utf-8'))
input_drift = [x['path'] for x in inputs if sha(home/x['path']) != x['sha256']]
result = {'at':datetime.datetime.now(datetime.timezone.utc).isoformat(),'seal':seal.name,'sourceFiles':len(owned),'sourceDrift':drift,'protectedFiles':len(protected),'protectedDrift':protected_drift,'intakeInputs':len(inputs),'inputDrift':input_drift,'passed':not drift and not protected_drift and not input_drift}
print(json.dumps(result,indent=2))
sys.exit(0 if result['passed'] else 1)
