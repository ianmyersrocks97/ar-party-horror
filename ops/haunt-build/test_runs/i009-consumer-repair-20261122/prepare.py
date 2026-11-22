import hashlib, importlib.util, json, shutil
from pathlib import Path
ROOT=Path('D:/AR-Party-Horror')
OUT=Path(__file__).parent
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
manifest={}
for receipt,folder in [('ops/haunt-build/reviews/root-garment-integration.json','d56-before'),('ops/haunt-build/reviews/terra-dracula-mirror-author.json','h010-before')]:
    data=json.loads((ROOT/receipt).read_text(encoding='utf-8-sig'))
    paths=list(data.get('sourceHashes',{}))
    if folder=='h010-before':
        paths=['gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-ritual'+s for s in ['.cjs','.json','.test.cjs']]
    paths.append(receipt)
    for rel in paths:
        src=ROOT/rel; dst=OUT/folder/rel
        assert not dst.exists(),dst
        dst.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(src,dst)
        manifest[str(dst.relative_to(OUT)).replace('\\','/')]=sha(src)
(OUT/'before-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
spec=importlib.util.spec_from_file_location('campaign',ROOT/'ops/haunt-build/campaign.py'); m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);db=m.connect()
m.transition(db,'I-010-crossing-wards','REVIEW',owner='luna:I010',reason='Luna author finished7/7; original worker idle and verified. Frozen isolated module; independent Sol review pending.',evidence=['ops/haunt-build/reviews/luna-crossing-ward-author.json'])
m.finding(db,'I-009-garment-ward','I009-CONSUMER-PRE-CALLBACK-01','Terra sealed consumer review reproduces pre-clock cleanse and pre-tick command replacement debits. Both grouped callback defects repaired under one complete producer boundary contract; isolated accepted module unchanged.')
m.finding(db,'H-010-dracula-mirror','H010-CONTEXT-HOLD-TARGET-01','Sol sealed three-family review: legitimate moving target rejected, malformed native hold accepts early credit, observed invalid authority resurrects. Repair all three with complete nine-surface inventory.')
for owner,stream in [('root:I009','I009garment'),('terra:H010','H010dracula')]:
    row=m.claim(db,owner,1800,stream=stream); assert row,row
    print(json.dumps({k:row[k] for k in ['id','state','owner','revision']}))
m.audit(db);m.export(db)
print(json.dumps({'archivedFiles':len(manifest)}))
