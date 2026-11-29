'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root='C:/AR-Party-Horror',H=require(root+'/gameplay-dev/minotaur/haunt-harness.js');
const out=__dirname,results=[];
for(const room of H.ROOMS){
 const a=H.playWin(room),b=H.playWin(room),log=a.h.getLog(),snap=a.h.getSnapshot('p1');
 assert.equal(a.h.getPhase(),'COMPLETE');assert.equal(a.h.getCampaign().definitionId??H.H.DEFINITION_ID,'campaign.tribute-is-due.draft');
 assert.equal(log.filter(e=>e.type==='tribute-delivered').length,10);assert.ok(log.some(e=>e.type==='thread-laid'));assert.equal(H.hash(log),H.hash(b.h.getLog()));
 const value={room,definitionId:H.H.DEFINITION_ID,outcome:a.h.getPhase(),phases:H.phaseOrder(log),tributes:10,thread:snap.haunt.thread,logSha256:H.hash(log),scope:'existing simulated Tribute Is Due loop, not H0-01 all-living exit source acceptance'};
 results.push(value);fs.writeFileSync(path.join(out,room+'-replay.json'),JSON.stringify({result:value,log},null,2));
}
const R=require(root+'/gameplay-dev/minotaur-scene/sandbox/content/robot-catalog.cjs');assert.ok(!R.scenarios.some(s=>s.id==='finale:H10-02'));
const full=require(root+'/gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs');
const text=fs.readFileSync(root+'/gameplay-dev/minotaur-scene/sandbox/content/profession-event-hooks.cjs','utf8');assert.ok(!text.includes('captureContext:'));assert.ok(!text.includes('volumeDown:'));assert.ok(text.includes('captureCountsAsProof has no consumer'));
fs.writeFileSync(path.join(out,'reconciliation-probe-result.json'),JSON.stringify({results,h1002Public:false,c006AndroidProofReceipt:false},null,2));
console.log(JSON.stringify({pass:true,groups:4,results,h1002Public:false,c006AndroidProofReceipt:false},null,2));
