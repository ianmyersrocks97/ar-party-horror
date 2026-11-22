from pathlib import Path
base=Path('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content')
def replace(name, pairs):
 p=base/name; data=p.read_bytes()
 for old,new in pairs:
  old=old.encode();new=new.encode(); assert data.count(old)==1,(name,old,data.count(old));data=data.replace(old,new)
 p.write_bytes(data)
replace('status-cleanse-items.cjs',[
 ('  requireRunning(rt); ensure(rt);\r\n  if (!STATUS_TYPES.has(type)',"  const Inbound=require('./garment-ward-runtime.cjs');\r\n  return Inbound.incoming(rt,{subjectType,subjectId,type},options,options=>{\r\n  requireRunning(rt); ensure(rt);\r\n  if (!STATUS_TYPES.has(type)"),
 ('  ensure(rt).statuses.push(entry); return clone(entry);\r\n}', '  ensure(rt).statuses.push(entry); return clone(entry);\r\n  });\r\n}')])
replace('runtime.cjs',[
 ("this.tick(true);let result;switch(cmd.type)","const inbound=require('./garment-ward-runtime.cjs'),incomingContext=cmd.type==='world'&&p.action==='apply-status'?inbound.capture(this,p.data,cmd.actor):null;return inbound.run(this,incomingContext,()=>{this.tick(true);let result;switch(cmd.type)"),
 ("p.action,p.data,{incomingId,onCommitted:","p.action,p.data,{incomingId,context:incomingContext,onCommitted:"),
 ("else this.seen.set(key,signature);return result;}","else this.seen.set(key,signature);return result;});}")])
replace('world-runtime.cjs',[
 ('function stimulus(rt, id, action, payload = {}, context = {}) {\r\n  running(rt);', "function stimulus(rt, id, action, payload = {}, context = {}) {\r\n  const Inbound=require('./garment-ward-runtime.cjs');\r\n  const incomingContext=context.context??(action==='apply-status'?Inbound.capture(rt,{subjectType:payload.subjectType??'player',subjectId:payload.subjectId??id,type:payload.type},id):null);\r\n  return Inbound.run(rt,incomingContext,()=>stimulusBound(rt,id,action,payload,{...context,context:incomingContext}));\r\n}\r\nfunction stimulusBound(rt, id, action, payload = {}, context = {}) {\r\n  running(rt);"),
 ('{onCommitted:context.onCommitted}', '{onCommitted:context.onCommitted,context:context.context}')])
