import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RoomLocationRuntime} from '../.room-mapper/dist/location-runtime.js';
const frame='a'.repeat(64),transform=[2,0,0,5,0,-2,0,8,0,0,2,-4,0,0,0,1];
const cue={id:'door',label:'Door cue',kind:'room',center:[5,8,-4],radius:1,exitPadding:.2,cooldownMs:1000,event:'locationCue',enabled:true};
function fixture(){let time=100000;const runtime=new RoomLocationRuntime(frame,()=>time);runtime.register('phone-a');runtime.register('phone-b');runtime.setTriggers([cue]);let sequence=0;
 return {runtime,advance:ms=>time+=ms,align:(id='phone-a')=>runtime.align(id,transform,time),sample:(p=[0,0,0],extra={},id='phone-a')=>runtime.update(id,{frameId:frame,sequence:sequence++,sampledAtMs:time,trackingState:'tracking',arPosition:p,...extra})};}
test('room cues use transformed positions, per-phone occupancy, hysteresis and cooldown',()=>{
 const f=fixture();assert.equal(f.sample().events.length,0);f.align();
 const first=f.sample();assert.deepEqual(first.state.position,[5,8,-4]);assert.equal(first.events.length,1);
 f.advance(1500);assert.equal(f.sample().events.length,0,'Waiting inside never fires again');
 f.align('phone-b');assert.equal(f.sample([0,0,0],{},'phone-b').events.length,1,'Second phone has its own occupancy');
 assert.equal(f.sample([.55,0,0]).events.length,0);assert.equal(f.sample().events.length,0,'Hysteresis band never rearms');
 f.sample([1,0,0]);assert.equal(f.sample().events.length,1,'Actual exit and reentry fires');
 f.sample([1,0,0]);assert.equal(f.sample().events.length,0,'Cooldown suppresses immediate reentry');
 f.advance(1500);assert.equal(f.sample().events.length,0,'Suppressed reentry is not queued for later');
});
test('lost, stale, wrong-frame and stopped tracking cannot produce room cues or replay occupancy',()=>{
 const f=fixture();f.align();f.sample();
 assert.equal(f.sample([0,0,0],{trackingState:'limited'}).events.length,0);
 assert.equal(f.sample().state.position,null,'Tracking must localize again after AR loss');f.align();
 assert.equal(f.sample().events.length,0,'Restoring tracking inside does not repeat the cue');
 f.sample([1,0,0]);assert.equal(f.sample([0,0,0],{sampledAtMs:1}).events.length,0);
 assert.equal(f.sample([0,0,0],{frameId:'other'}).events.length,0);assert.equal(f.sample().state.position,null);
 f.align();f.advance(31000);assert.equal(f.sample().state.status,'stale');assert.equal(f.runtime.snapshot()[0].position,null);
 f.runtime.stop();f.align();assert.equal(f.sample().state.status,'stopped');assert.equal(f.sample().events.length,0);
});
test('GPS cues require fresh accurate reported fixes and operate independently of room alignment',()=>{
 const f=fixture();f.runtime.setTriggers([{id:'site',label:'Site cue',kind:'geo',latitude:0,longitude:0,radiusMeters:50,exitPaddingMeters:5,maxAccuracyMeters:15,cooldownMs:0,event:'locationCue',enabled:true}]);
 const gps=(extra={})=>({latitude:0,longitude:0,accuracyMeters:5,capturedAtMs:100000,...extra});
 assert.equal(f.sample([0,0,0],{geo:gps({accuracyMeters:100})}).events.length,0);
 assert.equal(f.sample([0,0,0],{geo:gps({capturedAtMs:1})}).events.length,0);
 assert.equal(f.sample([0,0,0],{geo:gps({longitude:.00042,accuracyMeters:10})}).events.length,0,'Uncertainty overlaps boundary');
 const entered=f.sample([0,0,0],{geo:gps(),trackingState:'unavailable'});assert.equal(entered.events.length,1);assert.equal(entered.state.position,null);
 assert.equal(f.sample([0,0,0],{geo:gps()}).events.length,0);
 f.sample([0,0,0],{geo:gps({longitude:.001})});assert.equal(f.sample([0,0,0],{geo:gps()}).events.length,1);
 assert.throws(()=>f.sample([0,0,0],{geo:gps({latitude:91})}));
});
test('runtime rejects nonuniform or projective matrices, malformed input and duplicate triggers',()=>{
 const f=fixture(),bad=[...transform];bad[0]=3;assert.throws(()=>f.runtime.align('phone-a',bad,100000));
 assert.throws(()=>f.sample([NaN,0,0]));assert.throws(()=>f.runtime.setTriggers([cue,cue]));
 const invalid={...cue,radius:Infinity};assert.throws(()=>f.runtime.setTriggers([invalid]));
 f.align();const first=f.sample();assert.equal(first.events.length,1);
 assert.equal(f.sample([1,0,0],{sequence:0}).events.length,0,'Old sequence cannot rearm');
});
