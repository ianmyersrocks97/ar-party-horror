export function createCampaignControls({getState,getActor,getCatalog,command}) {
  const el=id=>document.getElementById(id);
  const run=async(type,payload)=>{try{await command(type,payload)}catch(e){el('status').textContent=e.message}};
  el('setProfileLevel').onclick=()=>run('profile-level',{level:Number(el('profileLevel').value)});
  el('unlockTier').onclick=()=>{const p=getState()?.players?.[getActor()];if(p)run('unlock-tier',{tier:(p.professionTier||1)+1})};
  el('hauntAction').onclick=()=>run('action',{action:el('hauntActionSelect').value});
  return {refresh(){
    const state=getState(),p=state?.players?.[getActor()],ready=state?.lifecycle==='READY'&&p?.connected;
    const tier=p?.professionTier||1,level=p?.progression?.playerLevel||1,next=tier+1;
    el('profileInfo').textContent=p?`Lab profile: Level ${level}; profession tier ${tier}. Passive upgrades cost 0 EC. This testing profile does not award account XP.`:'Join to configure a lab progression profile.';
    el('setProfileLevel').disabled=!ready;el('profileLevel').disabled=!ready;
    el('unlockTier').textContent=next<=3?`Unlock tier ${next}`:'All tiers unlocked';
    el('unlockTier').disabled=!ready||next>3||!p?.availableTiers?.includes(next)||level<(next===2?5:10);
    const scenario=getCatalog()?.scenarios.find(s=>s.id===(state?.lifecycle==='READY'?el('scenario').value:state?.scenarioId));
    const actions=scenario?.actions||[],select=el('hauntActionSelect'),prior=select.value;
    if(select.dataset.scenario!==scenario?.id){select.replaceChildren(...actions.map(action=>new Option(action.replace(/^h[34]-/,'').replaceAll('-',' '),action)));select.dataset.scenario=scenario?.id||'';if(actions.includes(prior))select.value=prior;}
    el('hauntActions').hidden=!actions.length;
    el('hauntAction').disabled=state?.lifecycle!=='RUNNING'||!p?.connected||p.health<=0||!actions.includes(select.value);
  }};
}
