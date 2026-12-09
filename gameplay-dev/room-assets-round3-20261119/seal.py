"""Freeze the bounded source without staging the unrelated dirty repository."""
import difflib, hashlib, json, pathlib, sys, datetime
home = pathlib.Path(__file__).resolve().parent
root = home.parent.parent
label = sys.argv[1] if len(sys.argv) > 1 else 'luna-sealed'
if not label.replace('-', '').isalnum():
    raise ValueError('Invalid seal name')
out = home / label
if out.exists():
    raise ValueError('Seal already exists; never replace review evidence')
baseline = json.loads((home / 'baseline-manifest.json').read_text('utf-8-sig'))
owned = [
 'gameplay-dev/minotaur-scene/server.cjs',
 'gameplay-dev/minotaur-scene/PREPARED.md',
 *['gameplay-dev/minotaur-scene/sandbox/content/' + p for p in ['app.mjs','index.html','style.css','routes.cjs']],
]
newroot = root / 'gameplay-dev/minotaur-scene/sandbox/content/dressing'
newfiles = [p for p in newroot.rglob('*') if p.is_file() and not any(x in p.relative_to(newroot).parts for x in ['evidence','data','node_modules','.e2e'])]
paths = sorted(set(owned + [p.relative_to(root).as_posix() for p in newfiles]))
sha = lambda b: hashlib.sha256(b).hexdigest()
protected = [x for x in baseline['files'] if x['path'] not in owned]
drift = [x['path'] for x in protected if sha((root/x['path']).read_bytes()) != x['sha256']]
if drift:
    raise ValueError('Protected drift: ' + repr(drift))
out.mkdir()
rows, patch = [], []
for rel in paths:
    src = root / rel
    data = src.read_bytes()
    dest = out / 'source' / rel
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(data)
    rows.append({'path': rel, 'sha256': sha(data), 'bytes': len(data)})
    old = home / 'baseline' / rel
    try:
        before = old.read_text('utf-8-sig').splitlines(keepends=True) if old.exists() else []
        after = data.decode('utf-8-sig').splitlines(keepends=True)
        patch.extend(difflib.unified_diff(before, after, fromfile='baseline/'+rel, tofile=rel))
    except UnicodeError:
        patch.append('Binary source: '+rel+'\n')
manifest = {'recordedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'branch':baseline['branch'], 'baseCommit':baseline['baseCommit'], 'interfaceVersion':'haunt-room-dressing/1', 'files':rows, 'protectedFiles':len(protected), 'protectedChanges':drift}
(out/'source-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n','utf-8')
(out/'source-diff.patch').write_text(''.join(patch),'utf-8')
print(json.dumps({'seal':str(out),'files':len(rows),'protected':len(protected),'drift':drift}))
