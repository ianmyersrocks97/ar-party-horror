from pathlib import Path
import json,hashlib,importlib.util
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';OUT=Path(__file__).resolve().parent
report=OPS/'reviews/sol-i011-monster-control-source-contract.json'
assert hashlib.sha256(report.read_bytes()).hexdigest()=='843788a6631df70cf4a02d4f3e43cb4bbe09988d508fd67b9704c43f1bac7ba8'
s=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);db=m.connect()
before=[]
for jid,key in [('I-011-source-batch','item_rule:D213'),('I-012-source-batch','item_rule:D227')]:
 j=dict(db.execute('SELECT * FROM jobs WHERE id=?',(jid,)).fetchone());assert j['owner'] is None and j['state']=='READY';entries=json.loads(j['entries']);assert key in entries;before.append(j)
 entries.remove(key)
 m.enqueue(db,{'id':jid,'stream':j['stream'],'entries':entries,'deps':json.loads(j['deps']),'owned_paths':json.loads(j['owned_paths']),'state':'READY','reason':'D213/D227 split into source-reviewed I-011-monster-control; remaining original source batch remains ready.'})
paths=['gameplay-dev/minotaur-scene/sandbox/content/monster-control-items'+suffix for suffix in ['.cjs','.json','.test.cjs']]
assert all(not (ROOT/p).exists() for p in paths)
m.enqueue(db,{'id':'I-011-monster-control','stream':'I011control','entries':['item_rule:D213','item_rule:D227'],'deps':[],'owned_paths':paths+['ops/haunt-build/reviews/luna-monster-control-author.json'],'state':'READY','reason':'Sol843788a6 exact DRAFT source/API accepted for isolated authoring; runtime consumers pending. Root owns queue; Luna owns only three new module files and receipt.'})
claim=m.claim(db,'luna:I011-author',1800,stream='I011control');assert claim and claim['id']=='I-011-monster-control'
p=dict(db.execute('SELECT * FROM jobs WHERE id=?',('AUTO-f9f9c385780dbe31e2d3',)).fetchone());assert p['owner']=='luna:P010-repair'
m.transition(db,p['id'],'REVIEW',owner=p['owner'],reason='Luna isolated repair frozen: author17/17 and unchanged Sol36/36; independent retest pending; no runtime/Grok/system promotion.',evidence=['ops/haunt-build/reviews/luna-faith-leader-repair.json'])
m.audit(db);m.export(db)
(OUT/'before.json').write_text(json.dumps({'sourceJobs':before,'p010Job':p,'newOwnedPaths':paths,'sourceContractSha256':hashlib.sha256(report.read_bytes()).hexdigest()},indent=2)+'\n')
print('I011 split/claimed for Luna; P010 yielded to independent review. No shared gameplay paths touched.')
