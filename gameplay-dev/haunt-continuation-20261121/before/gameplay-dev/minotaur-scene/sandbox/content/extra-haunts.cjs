'use strict';

// S-BOSS H3/H8, gap-lane-02-boss-fights-fleshed-20261110.md.
// These are simulated finale objectives, not complete R1/R2/R3 campaigns.
const HUNTER = 'H3-02.no-more-hiding';
const FLOOD = 'H8-03.high-water';
const scenarios = [
  {id:HUNTER, source:'S-BOSS H3-02', status:'DESIGN DRAFT', title:'No More Hiding', minPlayers:2,
    roles:{'hunter-mirror':'spine','hunter-tag':'mouth'},
    instructions:'Two players: hold the mirror at spine; a different player at mouth tags the revealed hunter three times. Releasing the mirror hides it immediately.',
    limits:'Simulated finale. Hunter chase, freeze beam, physical sight and R1/R2 are not implemented.'},
  {id:FLOOD, source:'S-BOSS H8-03', status:'DESIGN DRAFT', title:'The Flood', minPlayers:1, durationMs:2000,
    roles:{'flood-seal':'mouth'},
    instructions:'Reach the high room (farthest from hall) with every living player and hold its entrance seal for 2 seconds. Draft clock: 180s multiplayer / 240s solo. A seal has 50 Health; each DEV flood rise removes 10. Re-seal if it breaks.',
    limits:'Simulated finale. Flood rises are explicit DEV stimuli; automatic room flooding, Watchman private warnings and physical water/AR are not implemented.'}
];

function isExtra(rt) { return [HUNTER,FLOOD].includes(rt.state.scenarioId); }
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
  o.highRoom=highRoom(rt.room);o.roles={'flood-seal':o.highRoom};
  o.deadlineAt=rt.now()+(living(rt).length===1?240000:180000);
  o.remainingMs=o.deadlineAt-rt.now();o.sealHealth=0;o.rises=0;
  rt.event('high-room-marked',null,{nodeRole:o.highRoom,deadlineAt:o.deadlineAt});
}
function fail(rt,reason) {
  rt.state.lifecycle='FAILED';rt.state.objective.holds={};
  rt.state.objective.failure=reason;rt.state.effects={suppressionUntil:0};
  for (const item of Object.values(rt.state.items)) item.effect=null;
  rt.event('failed',null,{reason});
}
function tick(rt,now) {
  if (!isExtra(rt)||rt.state.lifecycle!=='RUNNING') return;
  const o=rt.state.objective;
  for(const [id] of Object.entries(o.holds)) if(rt.state.players[id].health<=0) rt.cancel(id);
  const survivors=living(rt);
  if(rt.state.scenarioId===HUNTER) {
    o.visible=Object.values(o.holds).some(h=>h.role==='hunter-mirror');return;
  }
  o.remainingMs=Math.max(0,o.deadlineAt-now);
  if(now>=o.deadlineAt) {fail(rt,'Flood timer expired');return;}
  // Disconnection cannot remove a living participant from the escape requirement.
  o.arrived=survivors.filter(p=>p.connected&&p.nodeRole===o.highRoom).length;
  o.required=survivors.length;
  if(survivors.length&&o.sealHealth>0&&o.arrived===o.required) rt.finish();
}
function confirm(rt,id,hold) {
  if(rt.state.scenarioId!==FLOOD||hold.role!=='flood-seal') return;
  const duration=rt.state.players[id].classId==='profession-4'?1800:2000;
  if(rt.now()-hold.startedAt<duration) return;
  rt.cancel(id);rt.state.objective.sealHealth=50;
  rt.event('entrance-sealed',id,{health:50});tick(rt,rt.now());
}
function action(rt,id,action) {
  rt.tick();const p=rt.player(id),o=rt.state.objective;
  if(rt.state.lifecycle!=='RUNNING') throw Error('Scenario is not running');
  if(p.health<=0) throw Error('Downed participants cannot act');
  if(action==='tag-hunter'&&rt.state.scenarioId===HUNTER) {
    if(p.nodeRole!=='mouth') throw Error('Reach the hunter at mouth before tagging');
    const mirror=Object.values(o.holds).find(h=>h.role==='hunter-mirror'&&h.actor!==id);
    if(!mirror) throw Error('A different living player must hold the mirror at spine');
    o.progress++;rt.event('hunter-tagged',id,{count:o.progress,mirrorHolder:mirror.actor});
    if(o.progress===3) rt.finish();
  } else if(action==='flood-rise'&&rt.state.scenarioId===FLOOD) {
    o.rises++;o.sealHealth=Math.max(0,o.sealHealth-10);
    rt.event('flood-rise',id,{rise:o.rises,sealHealth:o.sealHealth,simulated:true});
    tick(rt,rt.now());
  } else throw Error('Action is unavailable in this objective');
  return rt.snapshot();
}
module.exports={HUNTER,FLOOD,scenarios,isExtra,highRoom,start,tick,confirm,action};
