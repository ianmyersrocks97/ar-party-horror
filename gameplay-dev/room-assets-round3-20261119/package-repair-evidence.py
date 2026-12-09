"""Copy settled evidence into an existing new repair seal, never an old seal."""
import datetime
import difflib
import hashlib
import json
import pathlib
import shutil
import sys

home = pathlib.Path(__file__).resolve().parent
root = home.parent.parent
label, test_label = sys.argv[1:3]
if not all(s.replace('-', '').isalnum() for s in (label, test_label)):
    raise ValueError('Invalid label')
if not label.startswith('terra-cycle'):
    raise ValueError('Only a new Terra repair seal can be packaged')
seal = home / label
manifest = json.loads((seal / 'source-manifest.json').read_text('utf-8'))
results = json.loads((home / test_label / 'results.json').read_text('utf-8-sig'))
if len(results) != 4 or any(r['exit'] != 0 or r['fail'] != 0 for r in results):
    raise ValueError('All four fresh suites must pass before packaging')
sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
for row in manifest['files']:
    if sha(root / row['path']) != row['sha256']:
        raise ValueError('Source changed after seal: ' + row['path'])
copies = {
    'tests': home / test_label,
    'repair-evidence': home / 'evidence' / label,
    'dressing-evidence': root / 'gameplay-dev/minotaur-scene/sandbox/content/dressing/evidence',
}
if any((seal / name).exists() for name in copies):
    raise ValueError('Evidence already exists; never overwrite a frozen packet')
if (seal / 'review-inputs').exists():
    raise ValueError('Review inputs already frozen')
for name, source in copies.items():
    shutil.copytree(source, seal / name)
input_paths = {r['path'] for r in json.loads((home / 'intake-input-hashes.json').read_text('utf-8-sig'))}
input_paths.update(['intake-input-hashes.json', 'ROOT-REVIEW-NOTES.md', 'USER-CONFIRMATION.md',
                    'SOL-REVIEW1-CLARIFICATIONS.md', 'ROOT-REVIEW1-CLARIFICATION-APPROVAL.md',
                    'sol-diagnosis1/report.md', 'grok-review-bound1/report.md',
                    'TERRA-CYCLE1-HANDOFF.md', 'GROK-CYCLE1-REVIEW-CONTRACT.md'])
if label == 'terra-cycle3':
    input_paths.update(['TERRA-CYCLE3-HANDOFF.md', 'sol-acceptance-final/report.md',
                        'grok-review-root-cycle2/report.md', 'ROOT-CYCLE2-REVIEW-CONTRACT.md',
                        'GROK-CYCLE3-REVIEW-CONTRACT.md'])
for rel in sorted(input_paths):
    dest = seal / 'review-inputs' / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(home / rel, dest)
index = []
handwritten = []
cycle_delta = []
for row in manifest['files']:
    index.append({**row, 'reviewMode': 'generated schema/count/hash' if row['path'].endswith('/catalog.private.json') else 'complete handwritten file and diff'})
    if not row['path'].endswith('/catalog.private.json'):
        baseline = home / 'baseline' / row['path']
        before = baseline.read_text('utf-8-sig').splitlines(keepends=True) if baseline.exists() else []
        after = (seal / 'source' / row['path']).read_text('utf-8-sig').splitlines(keepends=True)
        handwritten.extend(difflib.unified_diff(before, after, fromfile='baseline/' + row['path'], tofile=row['path']))
        if label == 'terra-cycle3':
            previous = home / 'root-cycle2/source' / row['path']
            previous_lines = previous.read_text('utf-8-sig').splitlines(keepends=True) if previous.exists() else []
            cycle_delta.extend(difflib.unified_diff(previous_lines, after, fromfile='root-cycle2/' + row['path'], tofile=row['path']))
(seal / 'review-source-index.json').write_text(json.dumps(index, indent=2) + '\n', encoding='utf-8')
(seal / 'handwritten-full-diff.patch').write_text(''.join(handwritten), encoding='utf-8')
if label == 'terra-cycle3':
    (seal / 'cycle3-delta.patch').write_text(''.join(cycle_delta), encoding='utf-8')
evidence = []
for name in [*copies, 'review-inputs']:
    for p in sorted((seal / name).rglob('*')):
        if p.is_file():
            evidence.append({'path': p.relative_to(seal).as_posix(), 'sha256': sha(p), 'bytes': p.stat().st_size})
(seal / 'evidence-manifest.json').write_text(json.dumps(evidence, indent=2) + '\n', encoding='utf-8')
summary = {'at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'seal': label, 'testSource': test_label,
           'sourceFiles': len(index), 'evidenceFiles': len(evidence), 'pass': sum(r['pass'] for r in results), 'fail': 0,
           'limitations': 'Source/test evidence only; Grok review, independent Sol acceptance and root integration pending. No persistent activation or physical-device qualification.'}
(seal / 'package.json').write_text(json.dumps(summary, indent=2) + '\n', encoding='utf-8')
print(json.dumps(summary))
