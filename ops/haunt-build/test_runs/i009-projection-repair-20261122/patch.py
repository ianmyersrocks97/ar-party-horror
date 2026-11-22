from pathlib import Path
import hashlib,importlib.util,json,shutil
ROOT=Path('D:/AR-Party-Horror');OUT=Path(__file__).parent;BASE=ROOT/'gameplay-dev/minotaur-scene/sandbox/content'
names=['garment-ward-runtime.cjs','world-runtime.cjs','app.mjs','garment-ward-runtime.test.cjs']
before={}
for name in names:
 src=BASE/name;dst=OUT/'before'/name;assert not dst.exists();dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dst);before[src.relative_to(ROOT).as_posix()]=hashlib.sha256(src.read_bytes()).hexdigest()
(OUT/'before-manifest.json').write_text(json.dumps(before,indent=2)+'\n',encoding='utf-8')
def replace(name,old,new):
 p=BASE/name;b=p.read_bytes();old=old.encode();new=new.encode();assert b.count(old)==1,(name,b.count(old));p.write_bytes(b.replace(old,new))
replace('world-runtime.cjs','  Garment.setup(rt);',"  if (Object.hasOwn(rt.state,'garmentWardItems') || Object.values(rt.state.items||{}).some(item=>item?.typeId===Garment.ROW.id)) Garment.setup(rt);")
replace('world-runtime.cjs','state.players[viewerId].garmentWard = Garment.snapshot(rt, viewerId);',"state.players[viewerId].garmentWard = require('./garment-ward-runtime.cjs').snapshot(rt, viewerId);")
replace('garment-ward-runtime.cjs','module.exports = { capture, run, incoming, block };',"""// A bad or stale passive binding must not break another profession's view.
// This projection never repairs authority; spending and checkpoint validation
// still use the strict module API and refuse unavailable state.
function snapshot(rt, actorId) {
  const unavailable = {sourceId:Garment.ROW.id,active:false,wornItemIds:[],blockedThisHaunt:false,unavailable:true};
  if (!rt?.state?.garmentWardItems) return unavailable;
  try { return Garment.snapshot(rt, actorId); }
  catch { return unavailable; }
}

module.exports = { capture, run, incoming, block, snapshot };""")
replace('app.mjs',"if(type.garmentWardEffect)return {targets:[],reason:p?.garmentWard?.blockedThisHaunt?", "if(type.garmentWardEffect)return {targets:[],reason:!p?.garmentWard?.active?'Garment Token is unavailable in this session.':p?.garmentWard?.blockedThisHaunt?")
s=importlib.util.spec_from_file_location('campaign',ROOT/'ops/haunt-build/campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);d=m.connect()
m.finding(d,'I-009-garment-ward','I009-PROJECTION-RELEVANCE-01','Actual committed747test suite reproduces18unrelatedSpatial setup failures and8Fisherman/Retail projection failures from D56 strict authority coupling. Sol confirms consumer-only relevance/availability repair; keep spend/save strict.')
r=m.claim(d,'root:I009',1800,stream='I009garment');assert r and r['id']=='I-009-garment-ward';m.audit(d);m.export(d)
print('D56 projection relevance repair applied; root owns I009')
