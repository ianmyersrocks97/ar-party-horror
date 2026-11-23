from pathlib import Path
import json,hashlib,shutil,importlib.util
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';OUT=Path(__file__).resolve().parent
s=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);db=m.connect();j=dict(db.execute('SELECT * FROM jobs WHERE id=?',('AUTO-f9f9c385780dbe31e2d3',)).fetchone());assert j['owner'] is None
m.finding(db,j['id'],'P010-HOLD-AUTHORITY-PHASE-PROVENANCE','Sol complete review7b82fae5: four mechanism families, lease continuity, context identity/callback/receipt guards, canonicalphase and all-room provenance.22/36 independent repro groups fail; original17pass. Luna repairs owned isolated files only.')
claim=m.claim(db,'luna:P010-repair',1800,stream=j['stream']);assert claim and claim['id']==j['id'];m.audit(db);m.export(db)
before={}
for f in ['profession-faith-leader.cjs','profession-faith-leader.json','profession-faith-leader.test.cjs']:
 p=ROOT/'gameplay-dev/minotaur-scene/sandbox/content'/f;b=OUT/'before'/f;b.parent.mkdir(parents=True,exist_ok=True);assert not b.exists();shutil.copy2(p,b);before[f]=hashlib.sha256(p.read_bytes()).hexdigest()
(OUT/'before.json').write_text(json.dumps(before,indent=2)+'\n');print('P010 bounded repair claimed for luna:P010-repair.')
