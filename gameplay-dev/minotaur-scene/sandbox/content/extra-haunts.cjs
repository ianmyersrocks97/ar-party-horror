'use strict';

// S-BOSS H3/H8, gap-lane-02-boss-fights-fleshed-20261110.md.
// These are simulated finale objectives, not complete R1/R2/R3 campaigns.
const HUNTER = 'H3-02.no-more-hiding';
const FLOOD = 'H8-03.high-water';
const DARKNESS = 'H1-01.burn-the-darkness';
const FloodWarning = require('./flood-rise-warning-runtime.cjs');
const scenarios = [
  {id:HUNTER, source:'S-BOSS H3-02', status:'DESIGN DRAFT', title:'No More Hiding', minPlayers:2,
    roles:{'hunter-mirror':'spine','hunter-tag':'mouth'},
    instructions:'Two players: hold the mirror at spine; a different player at mouth tags the revealed hunter three times. Releasing the mirror hides it immediately.',
    limits:'Simulated finale. Hunter chase, freeze beam, physical sight and R1/R2 are not implemented.'},
  {id:FLOOD, source:'S-BOSS H8-03', status:'DESIGN DRAFT', title:'The Flood', minPlayers:1, durationMs:2000,
    roles:{'flood-seal':'mouth'},
    instructions:'Reach the high room (farthest from hall) with every living player and hold its entrance seal for 2 seconds. Draft clock: 180s multiplayer / 240s solo. A seal has 50 Health; each DEV flood rise removes 10. Re-seal if it breaks.',
    limits:'Simulated finale. Flood rises are explicit DEV stimuli; automatic room flooding, Watchman private warnings and physical water/AR are not implemented.'},
  {id:DARKNESS, source:'S-BOSS H1-01', status:'DESIGN DRAFT', title:'Burn the Darkness', minPlayers:1, durationMs:5000,
    roles:{'burn-1':'hall','burn-2':'hall-fork','burn-3':'corner-a','burn-4':'corner-b','burn-5':'tribute-door'},
    instructions:'Burn each of the five distinct anchors with an uninterrupted 5-second hold. A tag interrupts your hold. Solo: hard; burn all five before your third tag. Solo mode is fixed by connected players at start. The room-node bindings are development choices, not physical measurements.',
    limits:'Simulated finale. Holds and tags are DEV inputs; the Darkness, shambler waves, chase, physical fire and phone AR are not implemented. Multiplayer tag consequences are unspecified by the source.'}
];

function isExtra(rt) { return [HUNTER,FLOOD,DARKNESS].includes(rt.state.scenarioId); }
function living(rt) { return Object.values(rt.state.players).filter(p=>p.health>0); }
function highRoom(room) {
  const distances = new Map([['hall',0]]), queue=['hall'];
  const allowed = new Set(require('./catalog.cjs').roles);
  for (let i=0;i<queue.length;i++) {
    const at=queue[i];
    for (const [a,b] of room.graph.edges) {
      const next=a===at?b:b===at?a:null;
      if (allowed.has(next)&&!distances.has(next)) { distances.set(next,distances.get(at)+1);queue.push(next); }
    }
  }
  if (distances.size!==allowed.size) throw Error('Flood needs a connected room graph');
  return [...distances].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0][0];
}
function start(rt) {
  if (!isExtra(rt)) return;
  const o=rt.state.objective;
  if (rt.state.scenarioId===HUNTER) {o.visible=false;return;}
  if (rt.state.scenarioId===DARKNESS) {
    o.roles=scenarios.find(s=>s.id===DARKNESS).roles;o.burned=[];o.required=5;o.progress=0;o.tags={};o.solo=Object.values(rt.state.players).filter(p=>p.connected).length===1;
    rt.event('darkness-objective-started',null,{required:o.required,solo:o.solo});return;
  }
  o.highRoom=highRoom(rt.room);o.roles={'flood-seal':o.highRoom};
  o.deadlineAt=rt.now()+(living(rt).length===1?240000:180000);
  o.remainingMs=o.deadlineAt-rt.now();o.sealHealth=0;o.rises=0;
  FloodWarning.bind(rt);
  rt.event('high-room-marked',null,{nodeRole:o.highRoom,deadlineAt:o.deadlineAt,watchmanId:o.watchmanId||null});
}
function fail(rt,reason) {
  FloodWarning.reset(rt);
  rt.state.lifecycle='FAILED';rt.state.objective.holds={};
  rt.state.objective.failure=reason;rt.clearTemporaryEffects();
  rt.event('failed',null,{reason});
}
function tick(rt,now) {
  if (!isExtra(rt)||rt.state.lifecycle!=='RUNNING') return;
  const o=rt.state.objective;
  for(const [id] of Object.entries(o.holds)) if(rt.state.players[id].health<=0) rt.cancel(id);
  const survivors=living(rt);
  if(rt.state.scenarioId===DARKNESS) return;
  if(rt.state.scenarioId===HUNTER) {
    o.visible=Object.values(o.holds).some(h=>h.role==='hunter-mirror');return;
  }
  FloodWarning.tick(rt);
  o.remainingMs=Math.max(0,o.deadlineAt-now);
  if(now>=o.deadlineAt) {fail(rt,'Flood timer expired');return;}
  // Disconnection cannot remove a living participant from the escape requirement.
  o.arrived=survivors.filter(p=>p.connected&&p.nodeRole===o.highRoom).length;
  o.required=survivors.length;
  if(survivors.length&&o.sealHealth>0&&o.arrived===o.required) rt.finish();
}
function confirm(rt,id,hold) {
  if(rt.state.scenarioId===DARKNESS&&/^burn-[1-5]$/.test(hold.role)) {
    const o=rt.state.objective,duration=rt.individualHoldDuration(id,5000);
    if(rt.state.players[id].health<=0||!rt.state.players[id].connected||rt.state.players[id].nodeRole!==hold.nodeRole){rt.cancel(id);return;}
    if(o.burned.includes(hold.role)){rt.cancel(id);return;}
    if(rt.now()-hold.startedAt<duration)return;
    for(const [actor,current] of Object.entries(o.holds))if(current.role===hold.role)rt.cancel(actor);
    o.burned.push(hold.role);o.progress=o.burned.length;
    rt.event('darkness-anchor-burned',id,{role:hold.role,count:o.progress,required:o.required});
    if(o.progress===o.required)rt.finish();return;
  }
  if(rt.state.scenarioId!==FLOOD||hold.role!=='flood-seal') return;
  const duration=rt.individualHoldDuration(id,2000);
  if(rt.now()-hold.startedAt<duration) return;
  rt.cancel(id);rt.state.objective.sealHealth=50;
  rt.event('entrance-sealed',id,{health:50});tick(rt,rt.now());
}
function action(rt,id,action) {
  rt.tick();const p=rt.player(id),o=rt.state.objective;
  if(rt.state.lifecycle!=='RUNNING') throw Error('Scenario is not running');
  rt.assertCanAct(p);
  if(action==='darkness-tag'&&rt.state.scenarioId===DARKNESS) {
    rt.cancel(id);
    o.tags[id]=(o.tags[id]||0)+1;rt.event('darkness-tagged',id,{count:o.tags[id],solo:o.solo});
    if(o.solo&&o.tags[id]===3)fail(rt,'Darkness tagged the solo burner three times before all anchors burned');
  } else if(action==='tag-hunter'&&rt.state.scenarioId===HUNTER) {
    if(p.nodeRole!=='mouth') throw Error('Reach the hunter at mouth before tagging');
    const mirror=Object.values(o.holds).find(h=>h.role==='hunter-mirror'&&h.actor!==id);
    if(!mirror) throw Error('A different living player must hold the mirror at spine');
    o.progress++;rt.event('hunter-tagged',id,{count:o.progress,mirrorHolder:mirror.actor});
    if(o.progress===3) rt.finish();
  } else if(action==='flood-plan-rise'&&rt.state.scenarioId===FLOOD) {
    const planned=FloodWarning.planRise(rt);
    rt.event('flood-rise-planned',id,{...planned,simulated:true});
  } else if(action==='flood-rise'&&rt.state.scenarioId===FLOOD) {
    o.rises++;o.sealHealth=Math.max(0,o.sealHealth-10);
    rt.event('flood-rise',id,{rise:o.rises,sealHealth:o.sealHealth,simulated:true});
    tick(rt,rt.now());
  } else throw Error('Action is unavailable in this objective');
  return rt.snapshot();
}
module.exports={HUNTER,FLOOD,DARKNESS,scenarios,isExtra,highRoom,start,tick,confirm,action};
