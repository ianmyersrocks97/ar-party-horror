from pathlib import Path
ROOT=Path(__file__).resolve().parents[4]
BASE=ROOT/'gameplay-dev/minotaur-scene/sandbox/content'
def edits(name, replacements):
    p=BASE/name
    raw=p.read_bytes()
    newline=b'\r\n' if b'\r\n' in raw else b'\n'
    text=raw.decode('utf-8').replace('\r\n','\n')
    for old,new,count in replacements:
        assert text.count(old)==count,(name,old[:100],text.count(old),count)
        text=text.replace(old,new)
    p.write_bytes(text.replace('\n',newline.decode()).encode('utf-8'))
edits('runtime.cjs',[
 ("Dracula=require('./dracula-mirror-runtime.cjs');","Dracula=require('./dracula-mirror-runtime.cjs'),Faith=require('./profession-faith-leader-runtime.cjs');",1),
 ('Queen.reset(this);Dracula.reset(this);const generation','Queen.reset(this);Dracula.reset(this);Faith.reset(this);const generation',1),
 ('clearTemporaryEffects(){Queen.reset(this);Dracula.reset(this);','clearTemporaryEffects(){Queen.reset(this);Dracula.reset(this);Faith.clearPending(this);',1),
 ('p.connected=false;Dracula.cancel(this,id);','p.connected=false;Faith.interrupt(this,id);Dracula.cancel(this,id);',1),
 ('World.beforeMove(this,id,old,nodeRole);Dracula.cancel(this,id);','World.beforeMove(this,id,old,nodeRole);if(old!==nodeRole)Faith.interrupt(this,id);Dracula.cancel(this,id);',1),
 ('begin(id,role,input={},command,onCommitted){this.tick();','begin(id,role,input={},command,onCommitted){if(Faith.own(role)&&!command)throw Error(\'Authenticated Pastoral Care begin required\');this.tick();',1),
 ("Queen.observe(this);if(role==='dracula-mirror-vertical')","Queen.observe(this);if(Faith.own(role)){Faith.begin(this,command);onCommitted?.();}if(role==='dracula-mirror-vertical')",1),
 ('Queen.observe(this);Dracula.observe(this);h.lastAt=this.now();Queen.observe(this);Dracula.observe(this);','Queen.observe(this);Dracula.observe(this);Faith.observe(this);h.lastAt=this.now();Queen.observe(this);Dracula.observe(this);Faith.observe(this);',1),
 ('delete this.state.objective.holds[id];Queen.observe(this);','delete this.state.objective.holds[id];Faith.cancel(this,id);Queen.observe(this);',1),
 ('roleNode(role){if(this.state.objective.roles)','roleNode(role){if(Faith.own(role))return Faith.roleNode(this,role);if(this.state.objective.roles)',1),
 ('tick(deferFisherman=false){Queen.observe(this);Dracula.observe(this);','tick(deferFisherman=false){Queen.observe(this);Dracula.observe(this);Faith.observe(this);',1),
 ('}finally{Queen.observe(this);Dracula.observe(this);}}','}finally{Queen.observe(this);Dracula.observe(this);Faith.observe(this);}}',1),
 ("this.requireWebFree(id);if(h.role==='dracula-mirror-vertical')","this.requireWebFree(id);if(Faith.own(h.role)){if(!command)throw Error('Authenticated Pastoral Care confirm required');if(Faith.confirm(this,command)){onCommitted?.();this.cancel(id);}return this.snapshot();}if(h.role==='dracula-mirror-vertical')",1),
 ('if(reduced>0||save?.insured||save?.spotter){Dracula.cancel(this,id);','if(reduced>0||save?.insured||save?.spotter){Faith.interrupt(this,id);Dracula.cancel(this,id);',1),
 ('return Dracula.guard(this,cmd,()=>crossing.run','return Faith.guard(this,cmd,()=>Dracula.guard(this,cmd,()=>crossing.run',1),
 ('return result;})));}','return result;}))));}',1)
])
edits('world-runtime.cjs',[
 ('  delete state.professionTracking;','  delete state.professionFaithLeader;\n  delete state.professionTracking;',1),
 ('    delete actor.fisherman;','    delete actor.fisherman;\n    delete actor.faithLeader;',1),
 ('  if (state.events) state.events = state.events.filter(event => {',"  if (state.objective?.holds) for (const [id,h] of Object.entries(state.objective.holds)) {\n    if (h.role?.startsWith('pastoral-care:') && id !== viewerId && h.role.slice('pastoral-care:'.length) !== viewerId) delete state.objective.holds[id];\n  }\n  if (state.events) state.events = state.events.filter(event => {\n    if (event.role?.startsWith('pastoral-care:')) return event.actor === viewerId || event.role.slice('pastoral-care:'.length) === viewerId;",1),
 ('  if (viewerId && state.players?.[viewerId]) {',"  if (viewerId && state.players?.[viewerId]) {\n    if (rt.state.professionFaithLeader) state.players[viewerId].faithLeader = require('./profession-faith-leader-runtime.cjs').snapshot(rt, viewerId);",1)
])
edits('session-checkpoints.cjs',[
 ("if(rt.state.scenarioId==='H6-01.dracula'&&rt.state.lifecycle==='RUNNING')record.draculaMirror", "if(rt.state.professionFaithLeader!==undefined)record.faithLeader=require('./profession-faith-leader-runtime.cjs').exportCheckpoint(rt,record.savedAt);\n  if(rt.state.scenarioId==='H6-01.dracula'&&rt.state.lifecycle==='RUNNING')record.draculaMirror",1),
 ("  if(!Array.isArray(r.tokens)||", "  require('./profession-faith-leader-runtime.cjs').validateCheckpoint(s,r.room,r.faithLeader,new Map(r.seen),r.savedAt);\n  if(!Array.isArray(r.tokens)||",1),
 ("  const tokens=new Map(r.tokens.map", "  if(r.faithLeader)require('./profession-faith-leader-runtime.cjs').restoreCheckpoint(rt,r.faithLeader,r.savedAt);\n  const tokens=new Map(r.tokens.map",1)
])
print('Wired gated P010 server adapter into runtime, privacy and checkpoint paths.')
