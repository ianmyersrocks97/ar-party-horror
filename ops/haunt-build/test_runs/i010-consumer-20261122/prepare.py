from pathlib import Path
import hashlib,importlib.util,json,re,shutil
ROOT=Path('D:/AR-Party-Horror');OPS=ROOT/'ops/haunt-build';OUT=Path(__file__).resolve().parent;CONTENT=ROOT/'gameplay-dev/minotaur-scene/sandbox/content'
files=['catalog.cjs','runtime.cjs','world-runtime.cjs','session-checkpoints.cjs','storage.cjs','app.mjs','world-controls.mjs','crossing-ward-runtime.cjs','crossing-ward-runtime.test.cjs','crossing-ward.browser.test.cjs','http.test.cjs','roster-http.test.cjs','runtime.test.cjs','storage.test.cjs','support-items.test.cjs','garment-ward-runtime.test.cjs','player-support-runtime.test.cjs','spatial-items-runtime.test.cjs','status-cleanse-runtime.test.cjs','truth-reveal-runtime.test.cjs']
s=importlib.util.spec_from_file_location('campaign',OPS/'campaign.py');m=importlib.util.module_from_spec(s);s.loader.exec_module(m);db=m.connect();j=dict(db.execute('SELECT * FROM jobs WHERE id=?',('I-010-crossing-wards',)).fetchone());assert j['owner'] is None
review=OPS/'reviews/sol-crossing-ward-retest-v2.json';assert review.exists(),'Independent acceptance must be sealed first'
assert 'PASS' in json.loads(review.read_text(encoding='utf-8-sig'))['verdict']
paths=sorted(set(json.loads(j['owned_paths'])+[str((CONTENT/f).relative_to(ROOT)).replace('\\','/') for f in files]+['ops/haunt-build/reviews/root-crossing-ward-integration.json']))
m.enqueue(db,{'id':j['id'],'stream':j['stream'],'entries':json.loads(j['entries']),'deps':[],'owned_paths':paths,'state':'READY','reason':'Isolated I010 accepted; root actual use/move/light/retry/checkpoint/phone consumer implementation on accepted bytes; no formal promotion.'})
claim=m.claim(db,'root:I010',1800,stream=j['stream']);assert claim and claim['id']==j['id'];m.audit(db);m.export(db)
before={}
for f in files+['crossing-ward-items.cjs','crossing-ward-items.json','crossing-ward-items.test.cjs']:
 p=CONTENT/f
 if p.exists():
  b=OUT/'before'/f;b.parent.mkdir(parents=True,exist_ok=True);assert not b.exists();shutil.copy2(p,b);before[f]=hashlib.sha256(p.read_bytes()).hexdigest()
(OUT/'before.json').write_text(json.dumps(before,indent=2)+'\n')
def replace(name,old,new,count=1):
 p=CONTENT/name;b=p.read_bytes();a=old.encode();z=new.encode();assert b.count(a)==count,(name,old[:50],b.count(a));p.write_bytes(b.replace(a,z))
replace('catalog.cjs',"const TierRuntime=require('./tier-runtime.cjs')", "const TENTH_ROSTER_TYPES=itemTypes.map(t=>t.id);\nfor(const row of require('./crossing-ward-items.json').items){\n  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate crossing ward ${row.id}`);\n  itemTypes.push({id:row.id,name:row.name,status:row.status,uses:row.uses,cooldownMs:row.cooldownMs,cost:row.sanityCost,targets:[row.target],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,effect:row.id==='D203'?'Place candlelight at your anchor for 30 seconds; ghosts cannot cross it.':'Seal the tribute door against monsters for 30 seconds.',effectKey:row.operation,wardEffect:true,crossingWardEffect:true,blockedClauses:[]});\n}\nconst TierRuntime=require('./tier-runtime.cjs')")
replace('catalog.cjs','const itemDefinition = id =>', 'const TENTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>TENTH_ROSTER_TYPES.includes(i.typeId));\nconst itemDefinition = id =>')
replace('catalog.cjs','NINTH_ROSTER_INSTANCE_IDS,instanceIds','NINTH_ROSTER_INSTANCE_IDS,TENTH_ROSTER_INSTANCE_IDS,instanceIds')
replace('storage.cjs','return validate(x,room);','if(Array.isArray(x?.instances)&&x.instances.length===C.TENTH_ROSTER_INSTANCE_IDS.length)return migrateLegacy(x,room,C.TENTH_ROSTER_INSTANCE_IDS);return validate(x,room);')
replace('world-runtime.cjs',"const Wards = require('./ward-items.cjs');","const Wards = require('./ward-items.cjs');\nconst Crossing = require('./crossing-ward-items.cjs');")
replace('world-runtime.cjs','const worldRemoved = W.tickWorldEffects(rt)',"const worldRemoved = (rt.state.crossingWardItemsI010 ? Crossing.tick(rt) : 0) + W.tickWorldEffects(rt)")
replace('world-runtime.cjs','  if (rt.state.playerSupportI008) PlayerSupport.reset(rt);','  if (rt.state.playerSupportI008) PlayerSupport.reset(rt);\n  if (rt.state.crossingWardItemsI010) Crossing.reset(rt);')
replace('world-runtime.cjs',"if (!Wards.canCross(rt, monsterId, anchorId)","if (rt.state.crossingWardItemsI010 && !Crossing.canCross(rt,{monsterId,fromAnchorId:monster.nodeRole,toAnchorId:nodeRole})) return {crossed:false,reason:'crossing-ward',monsterId,anchorId};\n  if (!Wards.canCross(rt, monsterId, anchorId)")
replace('world-runtime.cjs','function use(rt, id, itemId, target) {','function use(rt, id, itemId, target, onCommitted) {')
replace('world-runtime.cjs','  if (C.itemDefinition(item.typeId)?.playerSupportEffect) {',"  if (C.itemDefinition(item.typeId)?.crossingWardEffect) {\n    require('./crossing-ward-runtime.cjs').apply(rt,{actorId:id,itemId,target},onCommitted);\n    return true;\n  }\n  if (C.itemDefinition(item.typeId)?.playerSupportEffect) {")
replace('world-runtime.cjs','  delete state.garmentWardItems;','  delete state.garmentWardItems;\n  delete state.crossingWardItemsI010;')
replace('world-runtime.cjs','litAnchors: C.roles.filter(anchor => Wards.lightAt(rt, anchor)),','litAnchors: C.roles.filter(anchor => Wards.lightAt(rt, anchor) || rt.state.crossingWardItemsI010 && Crossing.lightAt(rt,anchor)),\n    crossingWards: rt.state.crossingWardItemsI010 ? Crossing.snapshot(rt).placements : [],')
replace('runtime.cjs','  use(id,itemId,target,onCommitted){this.tick(true);',"  use(id,itemId,target,onCommitted){const crossing=require('./crossing-ward-runtime.cjs');return crossing.run(this,crossing.capture(this,id,itemId,target),()=>this.useCurrent(id,itemId,target,onCommitted));}\n  useCurrent(id,itemId,target,onCommitted){this.tick(true);")
replace('runtime.cjs','if(World.use(this,id,itemId,target))','if(World.use(this,id,itemId,target,onCommitted))')
replace('runtime.cjs','return inbound.run(this,incomingContext,()=>{',"const crossing=require('./crossing-ward-runtime.cjs'),crossingContext=cmd.type==='use'?crossing.capture(this,cmd.actor,p.itemId,p.target):null;return crossing.run(this,crossingContext,()=>inbound.run(this,incomingContext,()=>{")
replace('runtime.cjs','return result;});}','return result;}));}')
replace('session-checkpoints.cjs',"garmentWardContract:require('./garment-ward-items.json').schema","garmentWardContract:require('./garment-ward-items.json').schema,crossingWardContract:require('./crossing-ward-items.json').version")
replace('session-checkpoints.cjs',"  if(s.professionFisherman!==undefined){","  if(s.crossingWardItemsI010!==undefined&&!require('./crossing-ward-items.cjs').validateState({state:s,room:r.room,now:()=>r.savedAt},s.crossingWardItemsI010))throw Error('Invalid crossing ward checkpoint');\n  if(s.professionFisherman!==undefined){")
replace('app.mjs','...(view.checkedAnchors||[])]','...(view.checkedAnchors||[]),...(view.crossingWards||[]).map(x=>x.anchorId)]')
replace('app.mjs','ring.userData.lit=lit;','ring.userData.lit=lit;ring.userData.crossingWards=(view.crossingWards||[]).filter(x=>x.anchorId===anchor).map(x=>x.sourceId);')
replace('world-controls.mjs',"${world.fakeView?' | DEV false image visible':''}","${world.crossingWards?.some(x=>x.sourceId==='D259')?' | Tribute door sealed against monsters':''}${world.fakeView?' | DEV false image visible':''}")
for f in files:
 if f.endswith('.test.cjs') and (CONTENT/f).exists():
  p=CONTENT/f;b=p.read_bytes();b=re.sub(rb'(?<!\d)105(?!\d)',b'107',b)
  b=b.replace(b'C.itemTypes.length,78',b'C.itemTypes.length,80').replace(b'playableItemTypes,78',b'playableItemTypes,80')
  b=b.replace(b'one hundred and five stable',b'one hundred and seven stable').replace(b'seventy-five additions',b'seventy-seven additions');p.write_bytes(b)
print('Root I010 consumer patch applied; accepted module bytes unchanged; lease root:I010')
