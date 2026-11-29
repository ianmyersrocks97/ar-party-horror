import sys,json,pathlib
sys.path.insert(0,str(pathlib.Path('ops/haunt-build/test_runs/sol-h011-resume-20261128').resolve()))
from audit import run,ROOT,OUT
for label,args in [
 ('candidate-search',['rg','-n','H0Thread|pharaoh|H8-02|gates-down|h0-thread-escape','gameplay-dev/minotaur','gameplay-dev/minotaur-scene/sandbox/content','--glob','*.js','--glob','*.cjs','--glob','*.json','--glob','!dressing/**']),
 ('new-minotaur-binding',['rg','-n','DEFINITION_ID|THREAD_|TRIBUTES_TO_WIN|checkProgress|strike|dispatch|module.exports','gameplay-dev/minotaur/haunt.js']),
 ('existing-tests-read',['rg','-n','test\\(|require\\(|mkdtemp|writeFile|createServer|listen\\(','gameplay-dev/minotaur/haunt.test.js','gameplay-dev/minotaur/haunt-p1.test.js','gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-ritual.test.cjs','gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-runtime.test.cjs','gameplay-dev/minotaur-scene/sandbox/content/profession-event-hooks.test.cjs','gameplay-dev/minotaur-scene/sandbox/content/robot-haunts.test.cjs']),
 ('fire-item-code-search',['rg','-n','COM-84|COM84|C-45|fire.?torch|fire.?hammer','gameplay-dev/minotaur','gameplay-dev/minotaur-scene/sandbox/content','sim','--glob','*.js','--glob','*.cjs','--glob','*.json','--glob','!dressing/**']),
]:
 p=run(label,args)
# Fully load required sources and preserve compact candidate rows.
m=json.loads((ROOT/'ops/haunt-build/catalog_manifest.json').read_text(encoding='utf-8-sig'))
ids={'H0-01','H8-02','H10-02','H6-01','COM-84','D203'}
rows=[e for e in m['entries'] if e['id'] in ids]
(OUT/'manifest-candidate-entries.json').write_text(json.dumps(rows,indent=2),encoding='utf-8')
print('MANIFEST',[(e['kind'],e['id'],e['status'],e.get('implementation_ref'),e['source_hash']) for e in rows])
q=json.loads((ROOT/'ops/haunt-build/test_runs/roster-resume-20261128/queue-before.json').read_text(encoding='utf-8-sig'))
rows=[e for e in q if any(i in str(e.get('entries')) for i in ids) or e['id'].startswith(('H-','I-011','P-010'))]
(OUT/'queue-candidate-entries.json').write_text(json.dumps(rows,indent=2),encoding='utf-8');print('QUEUE',[(e['id'],e['state'],e['owner']) for e in rows])
