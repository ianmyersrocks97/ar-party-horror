'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('D:/coach-live/node_modules/playwright'),{createSceneServer}=require('../../server.cjs');
for(const roomId of ['minotaur-room-a','minotaur-room-b'])test(`phone ward controls render light and checked anchors, block fake audio, and resume: ${roomId}`,async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'haunt-ward-phone-')),server=createSceneServer({port:0,sandboxDataRoot:temp}),browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await server.close();fs.rmSync(temp,{recursive:true,force:true});});
 const context=await browser.newContext({viewport:{width:390,height:844}}),errors=[];
 await context.addInitScript(()=>{window.__tones=[];const original=AudioContext.prototype.createOscillator;AudioContext.prototype.createOscillator=function(...args){const tone=original.apply(this,args),start=tone.start,ctx=this;tone.start=function(...args){window.__tones.push({hz:this.frequency.value,state:ctx.state});return start.apply(this,args);};return tone;};});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));const address=await server.whenReady;
 await page.goto(`http://127.0.0.1:${address.port}/sandbox/content/?room=${roomId}`);await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('READY'));
 await page.locator('#name').fill('Ward Tester');await page.locator('#join').click();await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('Ward Tester'));
 await page.locator('#profession').selectOption('profession-26');await page.locator('#selectClass').click();await page.waitForFunction(()=>document.querySelector('#participantInfo').dataset.classId==='profession-26');
 await page.locator('#scenario').selectOption('H1-01.burn-the-darkness');await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('RUNNING'));
 const run=new URL(page.url()).searchParams.get('run'),rt=server.contentManager.runs.get(run).runtime,actor=Object.values(rt.state.players)[0].id;
 async function tap(selector){const [response]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/command')),page.locator(selector).click()]);assert.equal(response.status(),200,await response.text());}
 async function move(to){const queue=[[rt.state.players[actor].nodeRole,[]]],seen=new Set();let steps;while(queue.length){const[at,p]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){steps=p;break;}for(const[a,b]of rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...p,next]]);}}assert.ok(steps);for(const nodeRole of steps){await page.locator('#movement').selectOption(nodeRole);await tap('#move');}}
 async function acquire(type){const item=Object.values(rt.state.items).find(i=>i.typeId===type);await move(item.nodeRole);await page.locator('#item').selectOption(item.id);await tap('#acquire');return item.id;}
 await tap('#toggleDarkness');const candles=await acquire('D70');await move('hall');await page.locator('#target').selectOption('anchor:hall');await tap('#use');
 await page.waitForFunction(()=>window.__contentDebug.getWardMarkers().some(m=>m.wardAnchor==='hall'&&m.lit));
 const visible=await page.evaluate(()=>window.__contentDebug.getMarkers());assert.ok(visible.some(m=>m.visible));assert.ok(visible.some(m=>!m.visible));
 const truth=await acquire('D110');await move('hall');await page.locator('#target').selectOption('anchor:hall');await tap('#use');await page.waitForFunction(()=>window.__contentDebug.getWardMarkers().some(m=>m.wardAnchor==='hall'&&m.checked&&m.lit));
 await page.locator('#audioKind').selectOption('fake-noise');await tap('#worldAudio');await page.waitForFunction(()=>document.querySelector('#worldFeedback').textContent.includes('fake-noise blocked'));assert.equal(await page.evaluate(()=>window.__tones.length),0);
 await page.locator('#worldStatus').selectOption('fake-view');await tap('#worldStatusApply');assert.equal(await page.evaluate(()=>window.__contentDebug.getFakeCueCount()),0);
 await move('hall-fork');await tap('#worldStatusApply');await page.waitForFunction(()=>window.__contentDebug.getFakeCueCount()===1);await move('hall');await page.waitForFunction(()=>window.__contentDebug.getFakeCueCount()===0);
 await move('hall-fork');await tap('#worldAudio');await page.waitForFunction(()=>window.__tones.some(t=>t.state==='running'));assert.equal(await page.evaluate(()=>window.__tones.length),1);
 await page.locator('#item').selectOption(candles);await tap('#drop');const om=await acquire('D18');await page.locator('#target').selectOption('room');await tap('#use');await page.locator('#audioKind').selectOption('fake-whisper');await tap('#worldAudio');await page.waitForFunction(()=>document.querySelector('#worldFeedback').textContent.includes('fake-whisper blocked'));assert.equal(await page.evaluate(()=>window.__tones.length),1);
 await page.locator('#checkpoint').click();await page.waitForFunction(()=>document.querySelector('#checkpointInfo').textContent.toLowerCase().includes('saved'));
 const evidence=path.resolve(__dirname,'../../../../ops/haunt-build/test_runs/browser-wards');fs.mkdirSync(evidence,{recursive:true});await page.locator('#worldControls').screenshot({path:path.join(evidence,roomId+'-controls.png')});await page.locator('#stage').screenshot({path:path.join(evidence,roomId+'-scene.png')});
 await page.reload();await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('Ward Tester'));await page.waitForFunction(()=>window.__contentDebug.getWardMarkers().some(m=>m.wardAnchor==='hall'&&m.checked&&m.lit));assert.equal(await page.evaluate(()=>window.__tones.length),0);
 await tap('#stop');await page.waitForFunction(()=>window.__contentDebug.getWardMarkers().length===0);assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
});
