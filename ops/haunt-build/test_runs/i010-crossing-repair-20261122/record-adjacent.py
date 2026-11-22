from pathlib import Path
import importlib.util
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build'
s=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);db=m.connect()
j=dict(db.execute('SELECT * FROM jobs WHERE id=?',('AUTO-f9f9c385780dbe31e2d3',)).fetchone())
assert j['owner']=='luna:P010',j
m.transition(db,j['id'],'REVIEW',owner=j['owner'],reason='Luna P010 source files frozen,17/17 author checks pass. Isolated module only; actual runtime/phone consumer pending; independent review next.',evidence=['ops/haunt-build/reviews/luna-faith-leader-author.json'])
m.transition(db,'H-010-dracula-mirror','REVIEW',reason='Sol independently accepted current Dracula consumer prerequisite module77/77 with14 stable paths; actual runtime/catalog/hold/checkpoint/phone consumer still pending.',evidence=['ops/haunt-build/reviews/sol-dracula-prerequisite-review.json'])
m.audit(db);m.export(db);print('P010 released to review and H010 prerequisite evidence recorded; no formal promotion.')
