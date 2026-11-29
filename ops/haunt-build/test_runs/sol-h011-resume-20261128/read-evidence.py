import json,pathlib,hashlib,sys
sys.path.insert(0,str(pathlib.Path('ops/haunt-build/test_runs/sol-h011-resume-20261128').resolve()))
from audit import ROOT,OUT
ranges={
 'sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md':[(55,87),(225,259),(267,277),(355,365),(378,387),(401,424)],
 'sim/part2/hidden_files/gap-lane-07-haunt-recipe-minotaur-fleshed-20261110.md':[(139,158),(467,480)],
 'sim/part2/hidden_files/gap-lane-11-animation-authoring-fleshed-20261110.md':[(228,234)],
 'sim/part2/hidden_files/decisions-20261110-user-locks.md':[(299,318)],
 'sim/part2/hidden_files/gap-lane-17-small-locks-bundle-20261110.md':[(389,407)],
 'gameplay-dev/full-roster-20261121/Horror Assets Full List.md':[(196,206)],
 'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md':[(60,64)],
 'gameplay-dev/minotaur/haunt.js':[(20,75),(250,267),(510,550)],
 'gameplay-dev/minotaur-scene/sandbox/content/robot-haunts.cjs':[(155,224),(229,257)],
 'gameplay-dev/minotaur-scene/sandbox/content/profession-event-hooks.cjs':[(1,55)],
}
evidence=[]
for path,spans in ranges.items():
 b=(ROOT/path).read_bytes();lines=b.decode('utf-8-sig').splitlines();nums=sorted(set(n for a,z in spans for n in range(a,z+1)));rows=[{'line':n,'text':lines[n-1],'utf8RowSha256':hashlib.sha256(lines[n-1].encode()).hexdigest()}for n in nums if n<=len(lines)]
 evidence.append({'path':path,'sha256':hashlib.sha256(b).hexdigest(),'rowHashConvention':'SHA-256 of UTF-8 decoded row without newline or BOM','rows':rows})
(OUT/'source-and-code-rows.json').write_text(json.dumps(evidence,indent=2,ensure_ascii=False),encoding='utf-8')
for e in evidence:
 print(e['path'],e['sha256'])
 if 'lane-11-' in e['path'] or 'lane-17-' in e['path'] or 'Horror Assets' in e['path']:
  for row in e['rows']: print(row['line'],row['text'])
inputs=['ops/haunt-build/catalog_manifest.json','ops/haunt-build/test_runs/roster-resume-20261128/queue-before.json','ops/haunt-build/reviews/terra-h011-source-selection.json','ops/haunt-build/reviews/sol-next-haunt-source-selection.json','ops/haunt-build/test_runs/roster-resume-20261128/routing.json']
for path in inputs:
 b=(ROOT/path).read_bytes();json.loads(b.decode('utf-8-sig'))
inputs+=['gameplay-dev/minotaur/engine.js','gameplay-dev/minotaur/haunt.js','gameplay-dev/minotaur/haunt-harness.js','gameplay-dev/minotaur/haunt-p1.test.js','gameplay-dev/minotaur/server.js','gameplay-dev/minotaur/brain.js','gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs','gameplay-dev/minotaur-scene/sandbox/content/world-runtime.cjs','gameplay-dev/minotaur-scene/sandbox/content/robot-haunts.cjs','gameplay-dev/minotaur-scene/sandbox/content/robot-haunt-definitions.json','gameplay-dev/minotaur-scene/sandbox/content/profession-event-hooks.cjs','gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-ritual.cjs','gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-runtime.cjs','gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs','gameplay-dev/minotaur-scene/sandbox/content/full-roster.json']
(OUT/'input-hashes-before.json').write_text(json.dumps({p:hashlib.sha256((ROOT/p).read_bytes()).hexdigest() for p in inputs},indent=2))
