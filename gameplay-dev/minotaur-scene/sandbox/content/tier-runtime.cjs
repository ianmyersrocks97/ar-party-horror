'use strict';
// Adapter for the existing finale lab. Profile fixtures are explicitly lab data;
// a completed finale never awards account XP or claims a complete haunt played.
const P = require('./progression.cjs');
const Legacy = require('./professions.cjs');
const byId = new Map(P.DATA.professions.map(p => [p.id, p]));
const legacyIds = new Set([1,4,5,6,11,14,21,22,23,24,26,37,46,47,52,62,67,69,70,71,75,90,94,95,97,99,100].map(n=>`profession-${n}`));
const actionTiers = new Map([2,3,7,8,9,10,13,25].map(n=>[`profession-${n}`,[1,2,3]]));
const wave4Ids = new Set(require('./profession-wave4.json').professions.map(p => p.id));
const wave5Ids = new Set(require('./profession-wave5.cjs').PROFESSION_IDS);
const wave6aIds = new Set(require('./profession-wave6a.cjs').PROFESSION_IDS.filter(id => id !== 'profession-61'));
const wave6bIds = new Set(require('./profession-wave6b.cjs').PROFESSION_IDS);
const tier = p => p.professionTier || 1;
function row(p) { return byId.get(p.classId)?.tiers.find(t => t.tier === tier(p)); }
function available(id) {
  if(actionTiers.has(id))return [...actionTiers.get(id)];
  if(wave4Ids.has(id)||wave5Ids.has(id)||wave6aIds.has(id)||wave6bIds.has(id))return [1,2,3];
  return (byId.get(id)?.tiers || []).filter(t => t.status === 'implemented' || t.tier === 1 && legacyIds.has(id)).map(t => t.tier);
}
const fixtureCache = new Map();
function fixture(level = 1) {
  if (![1,5,10].includes(level)) throw Error('Lab profile level must be 1, 5 or 10');
  let cached = fixtureCache.get(level);
  if (!cached) {
    let profile = P.createProfileProgression({playerLevel:level,ownedProfessionIds:[...byId.keys()]});
    for (const id of profile.ownedProfessionIds) profile = P.markProfessionPlayed(profile,id);
    cached = JSON.stringify(profile);
    fixtureCache.set(level, cached);
  }
  return JSON.parse(cached);
}
function configure(rt,id,level) {
  const p = rt.player(id);
  if (rt.state.lifecycle !== 'READY') throw Error('Configure a lab profile before start');
  if (![1,5,10].includes(level)) throw Error('Lab profile level must be 1, 5 or 10');
  if (p.progression && level < p.progression.playerLevel) throw Error('A profile level cannot decrease');
  p.progression = p.progression ? P.createProfileProgression({...p.progression,playerLevel:level}) : fixture(level);
  rt.event('lab-profile-level',id,{level});
  return rt.snapshot();
}
function unlock(rt,id,n) {
  const p = rt.player(id);
  if (rt.state.lifecycle !== 'READY') throw Error('Unlock tiers before start');
  if (!available(p.classId).includes(n)) throw Error('Tier has pending gameplay dependencies');
  const next = P.unlockTier(p.progression || fixture(),p.classId,n);
  p.progression = next;
  p.professionTier = n;
  rt.event('profession-tier-unlocked',id,{classId:p.classId,tier:n,ecCost:0});
  return rt.snapshot();
}
function select(p) {
  const earned = p.progression ? P.effectTier(p.progression,p.classId) : 1;
  p.professionTier = Math.max(...available(p.classId).filter(n => n <= earned));
  if (!Number.isFinite(p.professionTier)) p.professionTier = 1;
}
function setup(p) {
  select(p);
  p.professionState = {...Legacy.newState(),...P.resetRunState(p.classId,tier(p))};
  p.tattooPool = p.professionState.healthDamagePoolRemaining;
  p.capacity = P.capacity(p.classId,tier(p));
}
function roundKey(rt) { return `${rt.state.id}:round-${rt.state.round || 3}`; }
function start(rt) {
  for (const p of Object.values(rt.state.players)) {
    setup(p);
    p.sanity = Math.min(100,p.sanity + P.startSanityBonus(p.classId,tier(p)));
    const coins = row(p)?.effects.coinsPerRound ? P.roundStartCoins(p.classId,tier(p),p.professionState,roundKey(rt)) : 0;
    if (coins) {p.coins += coins; rt.event('investor-dividend',p.id,{coins});}
  }
}
function capacity(p) { return P.capacity(p.classId,tier(p)); }
function damageHealth(rt,p,amount) {
  const absorbed = P.absorbHealthDamage(p.classId,tier(p),p.professionState,amount);
  p.tattooPool = absorbed.remaining;
  let reduced = absorbed.reduced, insured = false, spotter = false, athleteSaved = false;
  const saved = P.consumeLethalSave(p.classId,tier(p),p.professionState,p.health,reduced);
  if (saved) { p.health = saved.healthAfter; p.professionState.insuranceUsed = true; reduced = 0; insured = true; }
  if (!insured && reduced > 0 && p.health > 0 && p.health - reduced <= 0 && p.effects?.spotterPhase === rt.state.id) {
    p.health = 10; reduced = 0; delete p.effects.spotterPhase; spotter = true;
  }
  if (!insured && !spotter) p.health = Math.max(0,p.health-reduced);
  if (amount > 0 && !insured && !spotter && row(p)?.effects.lowHealthThreshold) {
    const recovery = P.lowHealthRecovery(p.classId,tier(p),p.professionState,p.health);
    if (recovery) {p.health=Math.min(100,p.health+recovery.health);p.sanity=Math.min(100,p.sanity+recovery.sanity);p.professionState.secondWindUsed=true;athleteSaved=true;}
  }
  return {reduced,insured,spotter,athleteSaved,absorbed:absorbed.absorbed};
}
function damageSanity(rt,p,amount) {
  const buds=Object.values(rt.state.players).filter(x=>x.connected&&x.health>0&&x.classId==='profession-14');
  return P.sanityDamage(p.classId,tier(p),amount,{roomHasBudTender:buds.length>0,budTenderTier:Math.max(1,...buds.map(tier))});
}
function sanityCoins(rt,p,amount) {
  const coins=P.sanityDamageCoins(p.classId,tier(p),p.professionState,roundKey(rt),amount);
  if(coins){p.coins+=coins;p.professionState.streamerBonusUsed=true;rt.event('streamer-sanity-bonus',p.id,{coins});}
}
function discovery(rt,p,itemId,first) {
  if (!first) return;
  const coins=P.awardDiscoveryCoins(p.classId,tier(p),p.professionState);
  if(coins){p.coins+=coins;rt.event('hustle-discovery',p.id,{itemId,coins});}
}
function melee(p,base) { return P.meleeDamage(p.classId,tier(p),base); }
function duration(p,base) { return base*(row(p)?.effects.holdDurationMultiplier || 1); }
function abilitySpec(p) {
  const wave4 = require('./profession-wave4.cjs').abilitySpec(p);
  if (wave4) return wave4;
  const wave5 = require('./profession-wave5.cjs').abilitySpec(p);
  if (wave5) return wave5;
  const wave6a = require('./profession-wave6a.cjs').abilitySpec(p);
  if (wave6a) return wave6a;
  const wave6b = require('./profession-wave6b.cjs').abilitySpec(p);
  if (wave6b) return wave6b;
  const e=row(p)?.effects||{},base=Legacy.professions.find(x=>x.id===p.classId)?.ability;
  if (!base || !e.ability) return base || null;
  return {...base,uses:e.abilityUses,effect:row(p).effect || base.effect};
}
function ability(rt,id,target) {
  if(rt.state.players[id]?.classId==='profession-26')return require('./profession-information-runtime.cjs').ability(rt,id,target);
  const p=rt.actionPlayer(id),e=row(p)?.effects||{},spec=abilitySpec(p);
  if(rt.state.lifecycle!=='RUNNING')throw Error('Scenario is not running');
  if(!spec)throw Error('This profession has no active ability');
  const used=e.cadence==='round'?(p.professionState.abilityUsesByRound?.[roundKey(rt)]||0):p.professionState.abilityUses;
  if(used>=spec.uses)throw Error('Profession ability already used for this window');
  const targetType=typeof target==='string'&&target.startsWith('player:')?'teammate':target;
  if(!spec.targets.includes(targetType))throw Error('Invalid profession ability target');
  let other,result='',recipients=[];
  if(targetType==='teammate'){
    other=rt.state.players[target.slice(7)];
    if(!other||other.id===id||!other.connected||other.health<=0||other.nodeRole!==p.nodeRole)throw Error('Target must be a different connected living teammate at your node');
    if(e.ability==='setTeammateSanity'&&other.sanity!==0)throw Error('HR ability requires a teammate at 0 Sanity');
  }
  if(target==='objective') result=Legacy.objectiveHint(rt);
  if(target==='unclaimed-item') {const item=Legacy.nearestItem(rt,p);if(!item)throw Error('No unclaimed item remains');result=`Nearest unclaimed item: ${item.typeId} at ${item.nodeRole}.`;}
  if(target==='boss'&&rt.state.scenarioId==='H8-03.high-water')throw Error('No creature target in this slice');
  if(target==='room')recipients=Object.values(rt.state.players).filter(x=>x.connected&&x.health>0);
  // All target checks are complete before the counter is consumed.
  const effect=P.consumeAbility(p.classId,tier(p),p.professionState,{target,roundKey:roundKey(rt)});
  if(other){if(effect.kind==='setTeammateSanity'){other.sanity=effect.sanity;result=`${other.name} was steadied at ${effect.sanity} Sanity.`;}else{other.health=Math.min(100,other.health+effect.health);result=`${other.name} healed ${effect.health} Health.`;}}
  if(target==='room'){for(const to of recipients){to.health=Math.min(100,to.health+effect.health);to.sanity=Math.min(100,to.sanity+effect.sanity);}result=`Room rally healed ${recipients.length} connected living player(s) for ${effect.health} Health.`;}
  if(target==='boss'){rt.state.effects.bossDamageBonus=effect.damageBonus;result=`The creature is marked for +${effect.damageBonus} damage per hit this finale.`;}
  if(e.cadence==='round')p.professionState.abilityUses=effect.usesThisWindow;
  p.professionState.lastAbilityResult=result;
  rt.event('profession-ability',id,{target,result,uses:p.professionState.abilityUses});
  return rt.snapshot();
}
module.exports={tier,available,fixture,configure,unlock,select,setup,start,capacity,damageHealth,damageSanity,sanityCoins,discovery,melee,duration,abilitySpec,ability,actionTiers};
