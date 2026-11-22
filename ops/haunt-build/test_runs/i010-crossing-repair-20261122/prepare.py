from pathlib import Path
import importlib.util,json,hashlib,shutil
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';OUT=Path(__file__).resolve().parent
s=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);db=m.connect()
j=dict(db.execute('SELECT * FROM jobs WHERE id=?',('I-010-crossing-wards',)).fetchone());assert j['owner'] is None
m.finding(db,j['id'],'I010-CROSSING-AUTHORITY-BOUNDARY','Terra independent consumer review 6427bf75 reproduces detached monster/map/state/room/phase movement and active ward store deletion; root repairing complete crossing callback family.')
claim=m.claim(db,'root:I010-repair',1800,stream=j['stream']);assert claim and claim['id']==j['id'];m.audit(db);m.export(db)
before={}
for name in ['world-runtime.cjs','crossing-ward-runtime.test.cjs']:
 p=ROOT/'gameplay-dev/minotaur-scene/sandbox/content'/name;b=OUT/'before'/name;b.parent.mkdir(parents=True,exist_ok=True);assert not b.exists();shutil.copy2(p,b);before[str(p.relative_to(ROOT))]=hashlib.sha256(p.read_bytes()).hexdigest()
(OUT/'before.json').write_text(json.dumps(before,indent=2)+'\n')
print('Claimed bounded I010 crossing repair and archived original source.')
