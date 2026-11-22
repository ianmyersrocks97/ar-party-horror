'use strict';

const professions=[
  {sourceId:11,name:'Retiree',effect:'Once this finale, get one true hint about the current objective.',ability:{targets:['objective'],uses:1,effect:'Get one factual hint about the current objective.'}},
  {sourceId:14,name:'Bud Tender',effect:'Sanity damage is 10% lower for connected living players in the room.',passive:{kind:'room-sanity-reduction',amount:0.1}},
  {sourceId:21,name:'Chef',effect:'Food you eat restores 10 extra Health.',passive:{kind:'self-food-health',amount:10}},
  {sourceId:22,name:'Baker',effect:'Once this finale, restore 10 Health to a teammate.',ability:{targets:['teammate'],uses:1,effect:'Restore 10 Health to a teammate.'}},
  {sourceId:23,name:'Butcher',effect:'Your melee attacks deal 10 extra damage.',passive:{kind:'melee-damage',amount:10}},
  {sourceId:24,name:'Florist',effect:'Once this finale, learn which room contains the next objective.',ability:{targets:['objective'],uses:1,effect:'Get one factual hint about the current objective.'}},
  {sourceId:26,name:'Retail Worker',effect:'Once per round, learn which room holds the nearest unclaimed item.',ability:{targets:['unclaimed-item'],uses:1,effect:'Learn the room containing the nearest unclaimed item.'}},
  {sourceId:37,name:'Farmer',effect:'Food you eat restores 10 extra Health.',passive:{kind:'self-food-health',amount:10}},
  {sourceId:46,name:'Doctor',effect:'Healing items you use on another player restore 10 extra Health.',passive:{kind:'other-healing-health',amount:10}},
  {sourceId:47,name:'Nurse',effect:'Sanity healing you give restores 10 extra Sanity.',passive:{kind:'sanity-healing',amount:10}},
  {sourceId:52,name:'Pharmacist',effect:'Food or medicine you use restores 10 extra Health or Sanity.',passive:{kind:'food-medicine-healing',amount:10}},
  {sourceId:62,name:'Non-Profit CEO',effect:'Food or medicine you give another player restores 10 extra Health or Sanity.',passive:{kind:'other-food-medicine-healing',amount:10}},
  {sourceId:67,name:'Insurance Agent',effect:'Once this finale, a hit that would down you leaves you at 10 Health.',passive:{kind:'lethal-hit-save',amount:10}},
  {sourceId:71,name:'HR Manager',effect:'Once this finale, set a teammate at 0 Sanity to 20 Sanity.',ability:{targets:['teammate'],uses:1,effect:'Set a teammate’s Sanity to 20.'}},
  {sourceId:75,name:'Streamer',effect:'Gain 10 coins the first time you take Sanity damage this finale.',passive:{kind:'first-sanity-damage-coins',amount:10}},
  {sourceId:90,name:'Professor',effect:'Once this finale, get one true hint about the current objective.',ability:{targets:['objective'],uses:1,effect:'Get one factual hint about the current objective.'}},
  {sourceId:94,name:'Coach',effect:'Once this finale, restore 10 Health to every connected living player in your room.',ability:{targets:['room'],uses:1,effect:'Restore 10 Health to every connected living player in your room.'}},
  {sourceId:95,name:'Personal Trainer',effect:'Your melee attacks deal 10 extra damage.',passive:{kind:'melee-damage',amount:10}},
  {sourceId:97,name:'Student Athlete',effect:'Once this finale, when your Health falls below 30, restore 10 Health.',passive:{kind:'low-health-recovery',threshold:30,amount:10}},
  {sourceId:99,name:'Retired Teacher',effect:'Once this finale, mark the creature to take 10 extra damage per hit.',ability:{targets:['boss'],uses:1,effect:'Mark the creature for 10 additional damage from every hit this session.'}},
  {sourceId:100,name:'Stay-at-Home Parent',capacity:3,effect:'Carry 3 items.',passive:{kind:'inventory-capacity',amount:3}}
].map(x=>({...x,id:`profession-${x.sourceId}`,status:'LOCKED T1; T2/T3 not implemented',source:'Item Buff Table and Profession Passives.md'}));

function newState(){return{abilityUses:0,lastAbilityResult:'',insuranceUsed:false,secondWindUsed:false,streamerBonusUsed:false};}
function capacity(p){return p.classId==='profession-1'?4:p.classId==='profession-100'?3:2;}
function isFoodOrMedicine(type){return Boolean(type?.tags?.some(x=>x==='food'||x==='medicine'));}
function healingBonuses(actor,recipient,type,health,sanity){
  const canonical=require('./catalog.cjs').itemDefinition(type.id);
  const typed={...type,tags:type.tags||canonical?.tags||[]};
  const bonus=require('./progression.cjs').healingBonuses(actor.classId,actor.professionTier||1,{self:actor.id===recipient.id,type:typed,health,sanity});
  if(actor.classId==='profession-10'){
    const restored=require('./profession-action-runtime.cjs').modifyItemRestoration(null,actor,recipient,typed,{health,sanity});
    bonus.health+=restored.health-health;bonus.sanity+=restored.sanity-sanity;
  }
  return bonus;
}
function objectiveHint(rt){
  const id=rt.state.scenarioId,o=rt.state.objective,scenario=require('./catalog.cjs').scenarios.find(s=>s.id===id),roles=o.roles||scenario?.roles||{};
  const fact=(role,node)=>`Next objective step: ${role} at ${node}.`;
  if(id==='H1-01.burn-the-darkness'){const role=['burn-1','burn-2','burn-3','burn-4','burn-5'].find(x=>!o.burned?.includes(x));return role?fact(role,roles[role]):`All ${o.required||5} anchors are burned.`;}
  if(id==='H6-02.light-ritual')return o.progress<3?fact('vent',roles.vent):'All three vent holds are complete.';
  if(id==='H7-01.three-seals'){const role=['seal-a','seal-b','seal-c'].find(x=>!Object.values(o.holds||{}).some(h=>h.role===x));return role?fact(role,roles[role]):'All three seal holds are active.';}
  if(id==='H9-01.name-and-wards'){
    const fragment=['fragment-1','fragment-2','fragment-3'].find(x=>!o.fragments?.includes(x));if(fragment)return fact(fragment,roles[fragment]);
    if(!o.nameCorrect)return'Next objective step: submit the three discovered fragments in order.';
    for(const role of ['ward-door','ward-mirror','sage'])if(!Object.values(o.holds||{}).some(h=>h.role===role))return fact(role,roles[role]);
    return'All three banishment holds are active.';
  }
  if(id===require('./extra-haunts.cjs').HUNTER)return o.visible?fact('hunter-tag',roles['hunter-tag']):fact('hunter-mirror',roles['hunter-mirror']);
  if(id===require('./extra-haunts.cjs').FLOOD)return fact('flood-seal',o.highRoom||roles['flood-seal']);
  const role=Object.keys(roles)[0];return role?fact(role,roles[role]):`Current objective progress: ${Number.isFinite(o.progress)?o.progress:'not exposed by this DEV slice'}.`;
}
function nearestItem(rt,p){
  const edges=rt.room.graph.edges,dist=new Map([[p.nodeRole,0]]),queue=[p.nodeRole];
  for(let i=0;i<queue.length;i++){const at=queue[i];for(const[a,b]of edges){const next=a===at?b:b===at?a:null;if(next&&require('./catalog.cjs').roles.includes(next)&&!dist.has(next)){dist.set(next,dist.get(at)+1);queue.push(next);}}}
  const available=Object.values(rt.state.items).filter(i=>!i.owner&&dist.has(i.nodeRole)).sort((a,b)=>dist.get(a.nodeRole)-dist.get(b.nodeRole)||a.id.localeCompare(b.id));
  return available[0]||null;
}
function ability(rt,id,target){
  if(rt.state.players[id]?.classId==='profession-26')return require('./profession-information-runtime.cjs').ability(rt,id,target);
  const actor=rt.actionPlayer(id),definition=professions.find(p=>p.id===actor.classId),spec=definition?.ability;
  if(rt.state.lifecycle!=='RUNNING')throw Error('Scenario is not running');
  if(!spec)throw Error('This profession has no T1 active ability');
  if(actor.professionState.abilityUses>=spec.uses)throw Error('Profession ability already used this finale');
  const targetType=target?.startsWith('player:')?'teammate':target;
  if(!spec.targets.includes(targetType))throw Error('Invalid profession ability target');
  let result='';
  if(target==='objective')result=objectiveHint(rt);
  else if(target==='unclaimed-item'){const item=nearestItem(rt,actor);if(!item)throw Error('No unclaimed item remains');result=`Nearest unclaimed item: ${item.typeId} at ${item.nodeRole}.`;}
  else if(targetType==='teammate'){
    const otherId=target.slice('player:'.length),other=rt.state.players[otherId];
    if(!other||otherId===id||!other.connected||other.health<=0||other.nodeRole!==actor.nodeRole)throw Error('Target must be a different connected living teammate at your node');
    if(actor.classId==='profession-71'){if(other.sanity!==0)throw Error('HR ability requires a teammate at 0 Sanity');other.sanity=20;result=`${other.name} was steadied at 20 Sanity.`;}
    else {other.health=Math.min(100,other.health+10);result=`${other.name} healed 10 Health.`;}
  }else if(target==='room'){
    const healed=[];for(const p of Object.values(rt.state.players))if(p.connected&&p.health>0){p.health=Math.min(100,p.health+10);healed.push(p.id);}result=`Room rally healed ${healed.length} connected living player(s) for 10 Health.`;
  }else if(target==='boss'){
    if(rt.state.scenarioId===require('./extra-haunts.cjs').FLOOD)throw Error('No creature target in this slice');
    rt.state.effects.bossDamageBonus=10;result='The creature is marked for +10 damage per hit this finale.';
  }
  actor.professionState.abilityUses++;actor.professionState.lastAbilityResult=result;rt.event('profession-ability',id,{target,result,uses:actor.professionState.abilityUses});return rt.snapshot();
}
function sanityReduction(rt,p,amount){
  let reduced=amount;
  if(p.classId==='profession-6')reduced=Math.max(0,reduced-10);
  // DRAFT order when layers stack: Mortician flat reduction, Bud Tender room reduction, one-hit shield, hoodie.
  if(reduced>0&&Object.values(rt.state.players).some(x=>x.connected&&x.health>0&&x.classId==='profession-14'))reduced=Math.floor(reduced*0.9);
  if(reduced>0&&p.effects?.sanityShieldUntil>rt.now()){delete p.effects.sanityShieldUntil;reduced=0;}
  else if(reduced>0&&p.effects?.hoodieUntil>rt.now())reduced=Math.floor(reduced*0.5);
  return reduced;
}
function healthDamage(rt,p,amount){
  let reduced=amount,insured=false,spotter=false;
  if(amount>0&&p.classId==='profession-67'&&!p.professionState.insuranceUsed&&p.health>0&&p.health-reduced<=0){reduced=0;p.health=10;p.professionState.insuranceUsed=true;insured=true;}
  if(!insured&&amount>0&&p.effects?.spotterPhase===rt.state.id&&p.health>0&&p.health-reduced<=0){reduced=0;p.health=10;delete p.effects.spotterPhase;spotter=true;}
  if(!insured&&!spotter)p.health=Math.max(0,p.health-reduced);
  let athleteSaved=false;if(amount>0&&!insured&&!spotter&&p.classId==='profession-97'&&!p.professionState.secondWindUsed&&p.health>0&&p.health<30){p.health=Math.min(100,p.health+10);p.professionState.secondWindUsed=true;athleteSaved=true;}
  return{reduced,insured,spotter,athleteSaved};
}
module.exports={professions,newState,capacity,isFoodOrMedicine,healingBonuses,objectiveHint,nearestItem,ability,sanityReduction,healthDamage};
