export function createWorldControls({getState,getActor,command}){
  let audioContext=null,eventRun=null,knownAlarms=new Set(),knownFakeCues=new Set();
  const prepareAudio=()=>{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return null;audioContext||=new Audio();return audioContext;};
  document.addEventListener('pointerdown',()=>{prepareAudio()?.resume().catch(()=>{});},{once:true});
  async function playTone(kind){
    const audio=prepareAudio();if(!audio)return false;await audio.resume();if(audio.state!=='running')return false;
    const tone=audio.createOscillator(),gain=audio.createGain();tone.type='sine';tone.frequency.value=kind==='whisper'?180:kind==='taunt'?420:880;gain.gain.value=.035;tone.connect(gain);gain.connect(audio.destination);tone.start();tone.stop(audio.currentTime+(kind==='alarm'?.3:.18));tone.onended=()=>{tone.disconnect();gain.disconnect();};return true;
  }
  const $=id=>document.getElementById(id),send=async(action,data={})=>{
    try{await command('world',{action,data});if(action!=='fake-cue')$('worldFeedback').textContent='DEV stimulus applied.';}catch(e){$('worldFeedback').textContent=e.message;}
  };
  $('setMovementMode').onclick=()=>send('movement-mode',{mode:$('movementMode').value});
  $('toggleDarkness').onclick=()=>send(getState()?.worldEffectsDev?.darkness?'darkness-off':'darkness-on');
  $('wearWorldItem').onclick=()=>send('wear-item',{itemId:$('item').value});
  $('removeWorldItem').onclick=()=>send('unwear-item',{itemId:$('item').value});
  $('worldStatusApply').onclick=()=>{const state=getState(),id=getActor(),subject=$('worldSubject').value;send('apply-status',{subjectType:subject==='self'?'player':'anchor',subjectId:subject==='self'?id:state.players[id].nodeRole,type:$('worldStatus').value,durationMs:30000});};
  $('monsterTarget').onclick=()=>send('monster-target',{monsterId:'dev-haunt',targetId:getActor()});
  $('monsterCross').onclick=()=>{const state=getState(),monster=state?.monsters?.['dev-haunt'];if(monster)send('monster-cross',{monsterId:monster.id,anchorId:monster.nextNode,nodeRole:monster.nextNode,nextNode:monster.nodeRole});};
  $('worldAudio').onclick=async()=>{
    const p=getState()?.players?.[getActor()],kind=$('audioKind').value;
    if(kind.startsWith('fake-')){await send('fake-cue',{kind,anchorId:p.nodeRole});return;}
    if(p?.world?.audio?.[kind+'Muted']||p?.professionActions?.roomSilenced){$('worldFeedback').textContent=`${kind} sound blocked by active effect.`;return;}
    try{$('worldFeedback').textContent=await playTone(kind)?`Played DEV ${kind} sound.`:'Tap a control to enable sound.';}catch{$('worldFeedback').textContent='Sound is unavailable in this browser.';}
  };
  return {refresh(){
    const state=getState(),p=state?.players?.[getActor()],active=state?.lifecycle==='RUNNING'&&p?.connected&&p.health>0;
    const alarms=(state?.events||[]).filter(e=>e.type==='world-alarm-triggered'),keys=alarms.map(e=>JSON.stringify([e.at,e.monsterId,e.anchorId,e.sourceId]));
    const fakeCues=(state?.events||[]).filter(e=>e.type==='dev-fake-cue'),fakeKeys=fakeCues.map(e=>JSON.stringify([e.stimulusId,e.at,e.actor,e.kind,e.anchorId,e.blocked]));
    if(eventRun!==state?.id){eventRun=state?.id;knownAlarms=new Set(keys);knownFakeCues=new Set(fakeKeys);}
    else for(let i=0;i<alarms.length;i++)if(!knownAlarms.has(keys[i])){
      knownAlarms.add(keys[i]);const event=alarms[i];
      if(p?.connected&&state.lifecycle==='RUNNING'){
        if(p.professionActions?.roomSilenced)$('worldFeedback').textContent=`Alarm at ${event.nodeRole} silenced by Shush.`;
        else playTone('alarm').then(played=>{$('worldFeedback').textContent=played?`Alarm sounded at ${event.nodeRole}.`:`Alarm at ${event.nodeRole}; tap a control to enable sound.`;}).catch(()=>{$('worldFeedback').textContent=`Alarm at ${event.nodeRole}; audio unavailable.`;});
      }
    }
    knownAlarms=new Set(keys);
    for(let i=0;i<fakeCues.length;i++)if(!knownFakeCues.has(fakeKeys[i])){
      const cue=fakeCues[i];
      if(active&&p.nodeRole===cue.anchorId){
        if(cue.blocked||p.professionActions?.roomSilenced||p.world?.audio?.[cue.kind==='fake-whisper'?'whisperMuted':'tauntMuted'])$('worldFeedback').textContent=`${cue.kind} blocked at ${cue.anchorId}.`;
        else playTone(cue.kind==='fake-whisper'?'whisper':'taunt').then(played=>{$('worldFeedback').textContent=played?`Played DEV ${cue.kind} at ${cue.anchorId}.`:'Tap a control to enable sound.';}).catch(()=>{});
      }
    }
    knownFakeCues=new Set(fakeKeys);
    for(const button of document.querySelectorAll('#worldControls button'))button.disabled=!active;
    const kippah=state?.items?.[$('item').value];$('wearWorldItem').disabled=!active||kippah?.typeId!=='D67'||kippah.owner!==p?.id||kippah.spent;$('removeWorldItem').disabled=!active||!kippah?.worn||kippah.owner!==p?.id;
    const statuses=state?.worldEffectsDev?.statusTypes||[];if($('worldStatus').options.length!==statuses.length)$('worldStatus').replaceChildren(...statuses.map(x=>new Option(x,x)));
    $('toggleDarkness').textContent=state?.worldEffectsDev?.darkness?'DEV: leave darkness':'DEV: enter darkness';
    const world=p?.world,actions=p?.professionActions;
    $('worldControls').dataset.fakeView=String(Boolean(world?.fakeView));
    $('worldInfo').textContent=world?`${world.darkness?'Dark':'Lit'} room | ${world.light?'Personal light active':'No personal light'} | Movement: ${world.movementMode} | Monster can target you: ${world.targetable?'yes':'no'} | Tracked position: ${world.knownNode??'lost'}${world.litAnchors?.length?` | Candle circles: ${world.litAnchors.join(', ')}`:''}${world.checkedAnchors?.length?` | Checked anchors: ${world.checkedAnchors.join(', ')}`:''}${world.fakeView?' | DEV false image visible':''}${actions?.resting?' | Resting':''}${actions?.mapAnchorRoles?.length?` | Map anchors: ${actions.mapAnchorRoles.join(', ')}`:''}${world.revealed?.length?` | Revealed: ${world.revealed.map(x=>x.nodeRole).join(', ')}`:''}`:'Join and start an objective to test world effects.';
  }};
}
