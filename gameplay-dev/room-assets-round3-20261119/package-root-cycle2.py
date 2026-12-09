"""Freeze the tiny review correction's evidence without rewriting any prior seal."""
import datetime, difflib, hashlib, json, pathlib, re, shutil

home = pathlib.Path(__file__).resolve().parent
root = home.parent.parent
seal = home / 'root-cycle2'
evidence = home / 'evidence/root-cycle2'
manifest = json.loads((seal / 'source-manifest.json').read_text('utf-8'))
prior = json.loads((home / 'terra-cycle1/source-manifest.json').read_text('utf-8'))
prior_by_path = {r['path']: r for r in prior['files']}
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
run = json.loads((evidence / 'browser-run.json').read_text('utf-8-sig'))
tap = (evidence / 'browser.tap').read_text('utf-8-sig')
assert run['exit'] == 0 and re.search(r'^# fail 0$', tap, re.M)
assert not (seal / 'repair-evidence').exists()
changed = [r['path'] for r in manifest['files'] if prior_by_path[r['path']]['sha256'] != r['sha256']]
assert changed == sorted(['gameplay-dev/minotaur-scene/sandbox/content/dressing/client.mjs', 'gameplay-dev/minotaur-scene/sandbox/content/dressing/dressing.browser.test.cjs'])
handwritten, delta = [], []
for row in manifest['files']:
    rel = row['path']
    assert sha(root / rel) == row['sha256'] == sha(seal / 'source' / rel)
    if rel.endswith('/catalog.private.json'):
        continue
    live = (root / rel).read_text('utf-8-sig').splitlines(keepends=True)
    baseline = home / 'baseline' / rel
    old = baseline.read_text('utf-8-sig').splitlines(keepends=True) if baseline.exists() else []
    handwritten.extend(difflib.unified_diff(old, live, fromfile='baseline/' + rel, tofile=rel))
    if rel in changed:
        old = (home / 'terra-cycle1/source' / rel).read_text('utf-8-sig').splitlines(keepends=True)
        delta.extend(difflib.unified_diff(old, live, fromfile='terra-cycle1/' + rel, tofile=rel))
(seal / 'handwritten-full-diff.patch').write_text(''.join(handwritten), encoding='utf-8')
(seal / 'cycle2-delta.patch').write_text(''.join(delta), encoding='utf-8')
shutil.copytree(evidence, seal / 'repair-evidence')
shutil.copyfile(home / 'grok-review-terra-cycle1/report.md', seal / 'prior-grok-report.md')
rows = []
for p in sorted((seal / 'repair-evidence').rglob('*')):
    if p.is_file():
        rows.append({'path': p.relative_to(seal).as_posix(), 'bytes': p.stat().st_size, 'sha256': sha(p)})
(seal / 'evidence-manifest.json').write_text(json.dumps(rows, indent=2)+'\n', encoding='utf-8')
summary = {'at':datetime.datetime.now(datetime.timezone.utc).isoformat(), 'changedFiles':changed,
           'browserPass':int(re.search(r'^# pass (\d+)$',tap,re.M)[1]), 'browserFail':0,
           'browserRun':run, 'sourceFiles':len(manifest['files']),
           'fullHandwrittenDiffBytes':(seal/'handwritten-full-diff.patch').stat().st_size,
           'cycleDeltaBytes':(seal/'cycle2-delta.patch').stat().st_size,
           'priorFullGate':'terra-cycle1/tests/results.json;227/227 on prior source, not this version',
           'remainingGates':['actual Grok PASS','independent Sol acceptance','fresh full root integration/hash']}
(seal / 'package.json').write_text(json.dumps(summary,indent=2)+'\n',encoding='utf-8')
print(json.dumps(summary))
