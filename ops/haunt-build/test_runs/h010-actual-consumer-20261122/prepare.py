from pathlib import Path
import importlib.util,json,shutil,hashlib
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';OUT=Path(__file__).resolve().parent;C=ROOT/'gameplay-dev/minotaur-scene/sandbox/content'
files=['dracula-mirror-runtime.cjs','dracula-mirror-runtime.test.cjs','dracula-mirror.browser.test.cjs','catalog.cjs','storage.cjs','runtime.cjs','session-checkpoints.cjs','world-runtime.cjs','app.mjs','index.html','world-controls.mjs','http.test.cjs','roster-http.test.cjs','runtime.test.cjs','storage.test.cjs','support-items.test.cjs','garment-ward-runtime.test.cjs','player-support-runtime.test.cjs','spatial-items-runtime.test.cjs','status-cleanse-runtime.test.cjs','truth-reveal-runtime.test.cjs','crossing-ward-runtime.test.cjs','crossing-ward.browser.test.cjs']
s=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);db=m.connect();j=dict(db.execute('SELECT * FROM jobs WHERE id=?',('H-010-dracula-mirror',)).fetchone());assert j['owner'] is None
paths=sorted(set(json.loads(j['owned_paths'])+[(C/f).relative_to(ROOT).as_posix() for f in files]+['ops/haunt-build/reviews/terra-dracula-actual-consumer.json']))
m.enqueue(db,{'id':j['id'],'stream':j['stream'],'entries':json.loads(j['entries']),'deps':[],'owned_paths':paths,'state':'READY','reason':'Accepted isolated H010 prerequisites77/77; Terra now owns actual bounded runtime/catalog/holds/privatecheckpoint/phone consumer, root localcommit/queue. I010 checkpoint8226233 verified780+22. No formal promotion.'})
claim=m.claim(db,'terra:H010-consumer',1800,stream=j['stream']);assert claim and claim['id']==j['id'];m.audit(db);m.export(db)
before={}
for f in files+['dracula-mirror-ritual.cjs','dracula-mirror-ritual.json','dracula-mirror-ritual.test.cjs']:
 p=C/f
 if p.exists():
  b=OUT/'before'/f;b.parent.mkdir(parents=True,exist_ok=True);assert not b.exists();shutil.copy2(p,b);before[f]=hashlib.sha256(p.read_bytes()).hexdigest()
(OUT/'before.json').write_text(json.dumps(before,indent=2)+'\n');(OUT/'owned-files.json').write_text(json.dumps(files,indent=2)+'\n')
print('Claimed H010 actual consumer for terra:H010-consumer, source freeze can release.')
