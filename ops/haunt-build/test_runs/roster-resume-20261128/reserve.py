import sys,json,hashlib,subprocess,datetime
from pathlib import Path
ROOT=Path(__file__).resolve().parents[4]
sys.path.insert(0,str(ROOT/'ops/haunt-build'))
import campaign as c
OUT=Path(__file__).parent
def write(name,data):
    (OUT/name).write_text(json.dumps(data,indent=2)+'\n',encoding='utf-8')
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
assert subprocess.check_output(['git','branch','--show-current'],cwd=ROOT,text=True).strip()=='build/haunt-full-roster-20261121'
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=ROOT,text=True).strip()=='2cc1bea59a2fc9da21af34af2ccfec305a77a419'
assert not (OUT/'claims.json').exists(), 'Already reserved; do not repeat'
paths=set(subprocess.check_output(['git','diff','--name-only'],cwd=ROOT,text=True).splitlines())
for pattern in ['host/src/**/*','phone/Assets/Scripts/**/*','gameplay-dev/minotaur-scene/sandbox/content/monster-control-items.*','gameplay-dev/minotaur-scene/sandbox/content/profession-therapist.*']:
    paths.update(p.relative_to(ROOT).as_posix() for p in ROOT.glob(pattern) if p.is_file())
paths.update(['gameplay-dev/full-roster-20261121/source-manifest.json','ops/haunt-build/catalog_manifest.json'])
write('before-hashes.json',{p:sha(ROOT/p) for p in sorted(paths)})
reconciliation={'observedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'nativeInventory':['/root running'], 't3ThreadId':'9c74d05e-accc-4a44-9c39-0a2a0d08a2ec','pendingBackgroundTasks':[], 'oldI011Worker':'/root/items_lane','oldI011Terminal':'Prior Luna usage-limit error; no author receipt. Native inventory no longer includes worker and T3 parent reports no background tasks.', 'replacementBasis':'Actual native and T3 inventories inspected once before replacement, not expired lease alone.', 'pathsPreserved':'before-hashes.json','workspace':'C:/AR-Party-Horror','oldWorkspace':'D:/AR-Party-Horror is no longer the checkout'}
write('worker-reconciliation.json',reconciliation)
db=c.connect()
c.recover(db,'I-011-monster-control','Native inventory only /root; parent T3 pendingBackgroundTasks=[]; old /root/items_lane terminal usage-limit error, no author receipt. Three partial files preserved in roster-resume-20261128/before-hashes.json. See worker-reconciliation.json.')
i=c.claim(db,'luna:I011-resume-20261128',1800,'I011control')
assert i and i['id']=='I-011-monster-control'
p=dict(db.execute("SELECT * FROM jobs WHERE id='AUTO-f9f9c385780dbe31e2d3'").fetchone())
write('p010-before.json',p)
base='gameplay-dev/minotaur-scene/sandbox/content/'
owned=json.loads(p['owned_paths'])+[base+x for x in ['profession-faith-leader-runtime.cjs','profession-faith-leader-runtime.test.cjs','runtime.cjs','session-checkpoints.cjs','world-runtime.cjs']]+['ops/haunt-build/reviews/root-p010-runtime-20261128.json']
c.enqueue(db,{'id':p['id'],'stream':'P010faith','entries':json.loads(p['entries']),'deps':[],'owned_paths':owned,'state':'READY','reason':'Accepted module 15923ef and later RR-1 repair retained. Root resumes bounded authenticated hold adapter and runtime integration; consumer/UI/save review still required. Prior acceptance evidence archived in p010-before.json; no promotion.'})
p=c.claim(db,'root:P010-runtime-20261128',1800,'P010faith')
assert p and p['id']=='AUTO-f9f9c385780dbe31e2d3'
c.transition(db,i['id'],'IMPLEMENTING',owner=i['owner'],reason='Luna isolated I011 author dispatch authorized; exact four owned paths.')
c.transition(db,p['id'],'IMPLEMENTING',owner=p['owner'],reason='Root serialized P010 server consumer implementation; tier publication remains gated.')
write('claims.json',{'I011':i,'P010':p})
c.export(db)
print(json.dumps({'workspace':str(ROOT),'I011':i['revision'],'P010':p['revision']}))
