'use strict';
// Diagnostic observations of the isolated P008 candidate, not acceptance tests.
const assert=require('node:assert/strict');
const F=require('../../../gameplay-dev/minotaur-scene/sandbox/content/profession-fisherman.cjs');
function rig(){return{nowMs:1000,state:{id:'run-1',generation:1,roomId:'minotaur-room-a',lifecycle:'RUNNING',roundMode:'DEV_FINALE',roundKey:'dev:round-1',players:{a:{id:'a',classId:'profession-38',professionTier:1,connected:true,health:100,sanity:50,nodeRole:'hall'}}}};}
const observations=[];
{
 const c=rig();c.state.professionFisherman={version:1,completed:[],rests:{a:{actorId:'a',tier:1,roundKey:'dev:round-1',startedAt:-9999,completeAt:1,nodeRole:'hall'}}};
 const accepted=F.validateState(c.state),events=F.tick(c);assert.equal(accepted,true);assert.equal(c.state.players.a.sanity,60);
 observations.push({id:'P008-NEGATIVE-SAVED-TIME',confirmed:true,validationAccepted:accepted,sanityAfter:c.state.players.a.sanity,events,required:'Reject negative and future checkpoint rest timestamps using savedAt context before restore; no immediate healing from forged elapsed time.'});
}
{
 const c=rig();F.begin(c,'a');c.nowMs=9000;F.tick(c);c.nowMs=5000;F.tick(c);const survived=Boolean(c.state.professionFisherman.rests.a);c.nowMs=11000;const events=F.tick(c);assert.equal(survived,true);assert.equal(c.state.players.a.sanity,60);
 observations.push({id:'P008-CLOCK-REGRESSION',confirmed:true,restSurvivedBackwardClock:survived,sanityAfter:c.state.players.a.sanity,events,required:'An observed backward clock during an armed rest must cancel/reject its continuity, even if the regressed time remains after startedAt.'});
}
{
 const c=rig();delete c.state.players.a.connected;F.begin(c,'a');c.nowMs=11000;const events=F.tick(c);assert.equal(c.state.players.a.sanity,60);
 observations.push({id:'P008-CONNECTED-BOOLEAN',confirmed:true,connectedFieldPresent:false,sanityAfter:c.state.players.a.sanity,events,required:'Require explicit connected===true when beginning and completing a connected-player action; malformed checkpoint participant data must not earn credit.'});
}
process.stdout.write(JSON.stringify({kind:'REPRODUCED_DEFECTS_NOT_ACCEPTANCE',observations},null,2)+'\n');
