from pathlib import Path
root=Path(__file__).resolve().parents[4]
p=root/'gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs'
text=p.read_bytes().decode('utf-8')
start=text.index('  begin(id,role,input={},command,onCommitted)')
end=text.index('  renew(id,input={})',start)
text=text[:start]+'''  begin(id,role,input={},command,onCommitted){
    const faith=Faith.own(role);
    if(faith&&!command)throw Error('Authenticated Pastoral Care begin required');
    this.tick();const p=this.player(id),seq=input.seq,holdId=input.holdId;
    if(this.state.lifecycle!=='RUNNING')throw Error('Scenario is not running');
    this.assertCanAct(p);this.requireWebFree(id);
    if(faith)Faith.validateBegin(this,id,role);
    else{if(!this.roleNode(role))throw Error('Unknown objective role');if(p.nodeRole!==this.roleNode(role))throw Error('Participant is not at required spatial role');}
    this.validateWebThawBegin(id,role,p);
    if(this.state.scenarioId===C.scenarios[2].id&&role.startsWith('fragment-')){if(!this.state.objective.fragments.includes(role)){this.state.objective.fragments.push(role);this.event('fragment-discovered',id,{role});}return this.snapshot();}
    if(!Number.isSafeInteger(seq)||seq<1||typeof holdId!=='string'||!holdId||holdId.length>100)throw Error('Invalid input identity');
    if(seq<=(this.inputWatermarks[id]||0))throw Error('Stale input');
    this.cancel(id);this.inputWatermarks[id]=seq;
    if(faith)Faith.inputCommitted(this,id,seq);
    const holdState=this.state,holds=holdState.objective.holds;
    const provisional={actor:id,role,nodeRole:p.nodeRole,holdId,seq,startedAt:this.now(),lastAt:this.now(),elapsed:0,accountedAt:this.now()};
    holds[id]=provisional;
    try{Queen.observe(this);if(faith)Faith.begin(this,command);}
    catch(error){if(faith&&holds[id]===provisional){delete holds[id];if(this.state===holdState)Faith.cancel(this,id);}throw error;}
    if(faith)onCommitted?.();
    if(role==='dracula-mirror-vertical'){if(!command)throw Error('Authenticated Dracula begin required');Dracula.begin(this,id,command);onCommitted?.();}
    this.event('hold-begin',id,{role});this.tick();return this.snapshot();
  }
'''+text[end:]
old="this.inputWatermarks[id]=Math.max(this.inputWatermarks[id]||0,input.seq);const h=this.state.objective.holds[id];"
new="this.inputWatermarks[id]=Math.max(this.inputWatermarks[id]||0,input.seq);const h=this.state.objective.holds[id];if(h&&Faith.own(h.role))Faith.inputCommitted(this,id,this.inputWatermarks[id]);"
assert text.count(old)==1;text=text.replace(old,new)
p.write_bytes(text.encode('utf-8'))
