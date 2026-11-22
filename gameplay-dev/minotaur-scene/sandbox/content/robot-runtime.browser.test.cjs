'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('D:/coach-live/node_modules/playwright'),{createSceneServer}=require('../../server.cjs');
for(const roomId of ['minotaur-room-a','minotaur-room-b'])test(`phone uses real scroll resources and cooperative mech defuse: ${roomId}`,async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'haunt-robot-phone-')),server=createSceneServer({port:0,sandboxDataRoot:folder}),browser=await chromium.launch({headless:true});let timer;
 t.after(async()=>{clearInterval(timer);await browser.close();await server.close();fs.rmSync(folder,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${(await server.whenReady).port}`,context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(`${base}/sandbox/content/?room=${roomId}`);await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('READY'));
 await page.locator('#name').fill('Core Tester');const[joined]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/join')),page.locator('#join').click()]);assert.equal(joined.status(),201);const core=await joined.json();
 const run=new URL(page.url()).searchParams.get('run'),rt=server.contentManager.runs.get(run).runtime;let serial=0;
 const header=p=>({'content-type':'application/json',authorization:`Bearer ${p.token}`,'x-connection-epoch':String(p.epoch)});
 async function post(suffix,body,p,status=200){const res=await fetch(`${base}/sandbox/content/api/run/${run}/${suffix}`,{method:'POST',headers:p?header(p):{'content-type':'application/json'},body:JSON.stringify(body)});assert.equal(res.status,status,await res.clone().text());return res.json();}
 const a=await post('join',{name:'Stunner A'},null,201),b=await post('join',{name:'Stunner B'},null,201),d=await post('join',{name:'Watcher'},null,201),helpers=[a,b,d],holds=new Map();
 async function command(p,type,payload){return post('command',{type,payload,actor:p.actor,commandId:`robot-browser-${++serial}`,generation:rt.state.generation},p);}
 let heartbeat=Promise.resolve();timer=setInterval(()=>{heartbeat=heartbeat.then(async()=>{for(const p of helpers){const h=holds.get(p.actor);if(h)await command(p,'renew',h);else await fetch(`${base}/sandbox/content/api/run/${run}/state`,{headers:header(p)});}}).catch(e=>errors.push(e.message));},400);
 async function tap(id){const[res]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/command')),page.locator(id).click()]);assert.equal(res.status(),200,await res.text());}
 async function move(p,to,ui=false){const queue=[[rt.state.players[p.actor].nodeRole,[]]],seen=new Set();let steps;while(queue.length){const[at,route]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){steps=route;break;}for(const[x,y]of rt.room.graph.edges){const next=x===at?y:y===at?x:null;if(next)queue.push([next,[...route,next]]);}}assert.ok(steps);for(const nodeRole of steps){if(ui){await page.locator('#movement').selectOption(nodeRole);await tap('#move');}else await command(p,'move',{nodeRole});}}
 async function hold(p,role){const input={holdId:`helper-hold-${++serial}`,seq:serial};await command(p,'begin',{role,...input});holds.set(p.actor,input);}
 await page.locator('#scenario').selectOption('finale:H10-03');assert.match(await page.locator('#scenarioInfo').textContent(),/Impossible solo.*four or more/);await tap('#start');
 const bricks=Object.values(rt.state.items).filter(i=>i.typeId==='D209').slice(0,3);for(let i=0;i<bricks.length;i++){const p=i===2?b:a;await move(p,bricks[i].nodeRole);await command(p,'acquire',{itemId:bricks[i].id});}
 const scroll=rt.state.items['r2-d261-01'];await move(core,scroll.nodeRole,true);await page.locator('#item').selectOption(scroll.id);await tap('#acquire');await move(core,'mouth',true);await move(d,'spine');await hold(d,'watcher');assert.equal(await page.locator('#use').isDisabled(),true);
 for(let i=0;i<3;i++)await command(i===2?b:a,'use',{itemId:bricks[i].id,target:'boss'});
 await page.waitForFunction(()=>document.querySelector('#use').disabled===false,{},{timeout:1600});await tap('#use');
 assert.equal(scroll.uses,2);assert.equal(rt.state.players[core.actor].sanity,90);assert.equal(rt.state.extensions.robotHaunts.status,'READY_TO_DEFUSE');assert.equal(rt.state.lifecycle,'RUNNING');
 const evidence=path.resolve(__dirname,'../../../../ops/haunt-build/test_runs/browser-robots');fs.mkdirSync(evidence,{recursive:true});await page.locator('#objectiveBrief').locator('..').screenshot({path:path.join(evidence,roomId+'-core.png')});
 for(const p of helpers){holds.delete(p.actor);await move(p,'spine');await hold(p,'defuse');}await move(core,'spine',true);await page.locator('#holdRole').selectOption('defuse');await page.locator('#hold').focus();await page.keyboard.down('Space');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('COMPLETE'),{},{timeout:9000});await page.keyboard.up('Space');
 assert.equal(rt.state.extensions.robotHaunts.finishReceipt.actors.length,4);assert.equal(rt.state.items[scroll.id].uses,2);assert.equal(rt.state.players[core.actor].sanity,90);
 await page.locator('#objectiveBrief').locator('..').screenshot({path:path.join(evidence,roomId+'-defused.png')});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
});
