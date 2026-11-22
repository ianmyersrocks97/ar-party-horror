"""Apply the prepared D56 consumer only after root releases the Queen gate.

No execution is implied by this draft. Replacements preserve existing newlines.
"""
from pathlib import Path
import sys

ROOT = Path('D:/AR-Party-Horror')
CONTENT = ROOT/'gameplay-dev/minotaur-scene/sandbox/content'
assert sys.argv[1:] == ['--root-owns-shared-files'], 'Explicit integration gate required'
changes = {}
def replace(name, before, after):
    data = changes.get(name, (CONTENT/name).read_bytes())
    newline = b'\r\n' if b'\r\n' in data else b'\n'
    old = before.encode().replace(b'\n', newline)
    new = after.encode().replace(b'\n', newline)
    assert data.count(old) == 1, (name, before[:100], data.count(old))
    changes[name] = data.replace(old, new)

replace('catalog.cjs', "const TierRuntime=require('./tier-runtime.cjs')", """const NINTH_ROSTER_TYPES=itemTypes.map(t=>t.id);
for(const row of require('./garment-ward-items.json').items){
  if(itemTypes.some(t=>t.id===row.id))throw Error(`Duplicate garment item ${row.id}`);
  itemTypes.push({id:row.id,name:row.name,status:row.status,provenance:row.provenance,uses:row.uses,cooldownMs:0,cost:row.sanityCost,targets:[],eligibleScenarios:'any',source:`${row.source.file}:${row.source.line}`,sourceText:row.source.text,effect:'While worn, block the first incoming curse once per haunt.',effectKey:row.operation,garmentWardEffect:true,blockedClauses:['The current lab exposes an explicit DEV curse stimulus; actual haunt curse-grab producers remain pending.']});
}
const TierRuntime=require('./tier-runtime.cjs')""")
replace('catalog.cjs', 'const itemDefinition = id =>', 'const NINTH_ROSTER_INSTANCE_IDS=instanceIds.filter(i=>NINTH_ROSTER_TYPES.includes(i.typeId));\nconst itemDefinition = id =>')
replace('catalog.cjs', 'EIGHTH_ROSTER_INSTANCE_IDS,instanceIds,roles:', 'EIGHTH_ROSTER_INSTANCE_IDS,NINTH_ROSTER_INSTANCE_IDS,instanceIds,roles:')
replace('storage.cjs', 'return migrateLegacy(x,room,C.EIGHTH_ROSTER_INSTANCE_IDS);return validate(x,room);', 'return migrateLegacy(x,room,C.EIGHTH_ROSTER_INSTANCE_IDS);if(Array.isArray(x?.instances)&&x.instances.length===C.NINTH_ROSTER_INSTANCE_IDS.length)return migrateLegacy(x,room,C.NINTH_ROSTER_INSTANCE_IDS);return validate(x,room);')

replace('world-runtime.cjs', "const Cleanse = require('./status-cleanse-items.cjs');", "const Cleanse = require('./status-cleanse-items.cjs');\nconst Garment = require('./garment-ward-items.cjs');")
replace('world-runtime.cjs', '  Cleanse.setup(rt);', '  Cleanse.setup(rt);\n  Garment.setup(rt);')
replace('world-runtime.cjs', '  Cleanse.reset(rt);', '  Cleanse.reset(rt);\n  if (rt.state.garmentWardItems) Garment.reset(rt);')
replace('world-runtime.cjs', '  const definition = W.ITEMS.get(item.typeId);', "  if (C.itemDefinition(item.typeId)?.garmentWardEffect) fail('Passive item must be worn through the DEV wear-item command');\n  const definition = W.ITEMS.get(item.typeId);")
replace('world-runtime.cjs', 'function stimulus(rt, id, action, payload = {}) {', 'function stimulus(rt, id, action, payload = {}, context = {}) {')
replace('world-runtime.cjs', "!['D67','D147','D150'].includes(item.typeId)", "!['D56','D67','D147','D150'].includes(item.typeId)")
replace('world-runtime.cjs', '      const stimulusId = `dev-${rt.state.generation}-${dev.stimulusSequence}`;', '      const stimulusId = context.incomingId ?? `dev-${rt.state.generation}-${dev.stimulusSequence}`;')
replace('world-runtime.cjs', """        const statusRuntime = Object.create(rt);
        statusRuntime.event = (eventType, eventActor, data = {}) => {
          if (eventType === 'world-status-applied' && Object.hasOwn(data, 'type')) { const {type: statusType, ...rest} = data; return rt.event(eventType, eventActor, {...rest, statusType}); }
          return rt.event(eventType, eventActor, data);
        };
        const result = W.applyStatus(statusRuntime, { subjectType, subjectId, type, ...(durationMs !== undefined ? { durationMs } : {}), origin: { kind: 'dev-stimulus', id: stimulusId } });""", """        const result = W.applyStatus(rt, { subjectType, subjectId, type, incomingId: stimulusId, ...(durationMs !== undefined ? { durationMs } : {}), origin: { kind: 'dev-stimulus', id: stimulusId } }, {onCommitted:context.onCommitted});""")
replace('world-runtime.cjs', "  delete state.playerSupportI008;", "  delete state.playerSupportI008;\n  delete state.garmentWardItems;")
replace('world-runtime.cjs', '    delete actor.playerSupport;', '    delete actor.playerSupport;\n    delete actor.garmentWard;')
replace('world-runtime.cjs', '    state.players[viewerId].playerSupport = playerSupportSnapshot(rt, viewerId);', '    state.players[viewerId].playerSupport = playerSupportSnapshot(rt, viewerId);\n    state.players[viewerId].garmentWard = Garment.snapshot(rt, viewerId);')

replace('world-effects.cjs', 'function applyStatus(rt, { subjectType, subjectId, type, sourceId, durationMs, phaseId, metadata = {}, origin }) {', 'function applyStatus(rt, { subjectType, subjectId, type, sourceId, durationMs, phaseId, roomId, metadata = {}, origin, incomingId }, options = {}) {')
replace('world-effects.cjs', '  const effect = { subjectType, subjectId, type, sourceId, metadata: clone(metadata) };', "  const garment = require('./garment-ward-runtime.cjs').block(rt, {subjectType,subjectId,type,sourceId,durationMs,phaseId,roomId,metadata,origin,incomingId}, options);\n  if (garment) return garment;\n  const effect = { subjectType, subjectId, type, sourceId, metadata: clone(metadata) };")
replace('world-effects.cjs', "rt.event('world-status-applied', subjectId, { type, sourceId,", "rt.event('world-status-applied', subjectId, { statusType: type, sourceId,")
replace('status-cleanse-items.cjs', 'function recordStatus(rt,{subjectType,subjectId,type,sourceId,roomId:room,durationMs,phaseId:phase,metadata={}}) {', 'function recordStatus(rt,{subjectType,subjectId,type,sourceId,roomId:room,durationMs,phaseId:phase,metadata={},origin,incomingId},options={}) {')
replace('status-cleanse-items.cjs', '  ensure(rt).statuses.push(entry); return clone(entry);', "  const garment=require('./garment-ward-runtime.cjs').block(rt,{subjectType,subjectId,type,sourceId,roomId:room,durationMs,phaseId:phase,metadata,origin,incomingId},options);\n  if(garment)return garment;\n  ensure(rt).statuses.push(entry); return clone(entry);")

replace('runtime.cjs', "case'world':World.stimulus(this,cmd.actor,p.action,p.data);result=this.snapshot();break;", "case'world':{const worldState=this.state,worldId=worldState.id,worldGeneration=worldState.generation,worldRoom=this.room,current=()=>this.state===worldState&&worldState.id===worldId&&worldState.generation===worldGeneration&&this.room===worldRoom;const incomingId='dev-'+require('node:crypto').createHash('sha256').update(signature).digest('hex');World.stimulus(this,cmd.actor,p.action,p.data,{incomingId,onCommitted:()=>{if(!current())throw Error('World command context changed');this.seen.set(key,signature);}});if(!current())throw Error('World command context changed');result=this.snapshot();if(!current())throw Error('World command context changed');break;}")
replace('session-checkpoints.cjs', "queenVentContract:require('./queen-vent-ward.json').schema", "queenVentContract:require('./queen-vent-ward.json').schema,garmentWardContract:require('./garment-ward-items.json').schema")
replace('session-checkpoints.cjs', '  if(s.professionFisherman!==undefined){', "  if(s.garmentWardItems!==undefined)require('./garment-ward-items.cjs').validateState({state:s,room:r.room,now:()=>r.savedAt},s.garmentWardItems);\n  if(s.professionFisherman!==undefined){")
replace('world-controls.mjs', "!['D67','D147','D150'].includes(wearable?.typeId)", "!['D56','D67','D147','D150'].includes(wearable?.typeId)")
replace('app.mjs', 'function itemRule(type,scenarioId,p){', "function itemRule(type,scenarioId,p){\nif(type.garmentWardEffect)return {targets:[],reason:p?.garmentWard?.blockedThisHaunt?'Your Garment Token has blocked its curse for this haunt.':p?.garmentWard?.wornItemIds.includes($('item').value)?'Your worn Garment Token will block the first incoming curse.':'Wear this item in World effect testing to block your first curse.'};")

# Every replacement was checked in memory before the first production write.
for name, data in changes.items(): (CONTENT/name).write_bytes(data)
(CONTENT/'garment-ward-runtime.cjs').write_bytes((Path(__file__).parent/'garment-ward-runtime.cjs').read_bytes())
print('Applied D56 integration to', len(changes)+1, 'files; validation remains required.')
