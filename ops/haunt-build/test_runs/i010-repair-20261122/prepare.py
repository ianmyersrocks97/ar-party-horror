import hashlib,importlib.util,json,shutil
from pathlib import Path
ROOT=Path('D:/AR-Party-Horror');OUT=Path(__file__).parent
paths=['gameplay-dev/minotaur-scene/sandbox/content/crossing-ward-items'+s for s in ['.cjs','.json','.test.cjs']]+['ops/haunt-build/reviews/luna-crossing-ward-author.json']
manifest={}
for rel in paths:
 src=ROOT/rel;dst=OUT/'before'/rel;assert not dst.exists();dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dst);manifest[rel]=hashlib.sha256(src.read_bytes()).hexdigest()
(OUT/'before-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
s=importlib.util.spec_from_file_location('campaign',ROOT/'ops/haunt-build/campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);d=m.connect()
m.finding(d,'I-010-crossing-wards','I010-BOUNDARY-INVENTORY-01','Sol independent complete nine-family review sealed;23groups5pass18fail plus author7/7. One combined correction contract foratomicpayment/deferredobserver,FREEeligibility,canonicalroom,phaseauthority,storebinding,strictrestore,movementorigin,andresources. No universal fixed geometry rule or rejection of safe equal maps.')
r=m.claim(d,'luna:I010',1800,stream='I010crossing');assert r and r['id']=='I-010-crossing-wards'
m.transition(d,'I-009-garment-ward','REVIEW',owner='root:I009',reason='Root repaired307/307, independent Terra accepted original32/32 extended38/38 focused95/95; frozen25sources10phoneartifacts stable. Scopedcommitnext, noGrok/systemproof.',evidence=['ops/haunt-build/reviews/root-garment-integration.json','ops/haunt-build/reviews/terra-garment-consumer-retest.json'])
m.audit(d);m.export(d)
print('I010 claimed Luna; D56 accepted scoped consumer REVIEW')
