'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('D:/coach-live/node_modules/playwright'),{createSceneServer}=require('../../server.cjs');
test('two mobile participants use world effects and hear a real alarm once without replay on reload',async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'haunt-world-browser-')),server=createSceneServer({port:0,sandboxDataRoot:temp}),browser=await chromium.launch({headless:true});
  t.after(async()=>{await browser.close();await server.close();fs.rmSync(temp,{recursive:true,force:true});});
  const address=await server.whenReady,base=`http://127.0.0.1:${address.port}`,errors=[];
  async function phone(name,run){
    const context=await browser.newContext({viewport:{width:390,height:844}});
    await context.addInitScript(()=>{
      window.__alarmTones=[];const original=AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator=function(...args){const tone=original.apply(this,args),start=tone.start,context=this;tone.start=function(...values){window.__alarmTones.push({frequency:this.frequency.value,contextState:context.state});return start.apply(this,values);};return tone;};
    });
    const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(`${base}/sandbox/content/${run?'?run='+run:''}`);
    await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('READY'));await page.locator('#name').fill(name);await page.locator('#join').click();await page.waitForFunction(name=>document.querySelector('#participantInfo').textContent.includes(name),name);return page;
  }
  const owl=await phone('Night Tester'),run=new URL(owl.url()).searchParams.get('run'),intro=await phone('Quiet Tester',run),rt=server.contentManager.runs.get(run).runtime;
  async function profession(page,id){await page.locator('#profession').selectOption(id);await page.locator('#selectClass').click();await page.waitForFunction(id=>JSON.parse(document.querySelector('#state').textContent).players.some(p=>p.class===id),id);await page.locator('#profileLevel').selectOption('10');await page.locator('#setProfileLevel').click();await page.waitForFunction(()=>document.querySelector('#profileInfo').textContent.includes('Level 10'));for(const tier of [2,3]){await page.locator('#unlockTier').click();await page.waitForFunction(tier=>document.querySelector('#participantInfo').textContent.includes('T'+tier),tier);}}
  await profession(owl,'profession-2');await profession(intro,'profession-3');await owl.locator('#start').click();await owl.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('RUNNING'));await intro.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('RUNNING'));
  const actorId=name=>Object.values(rt.state.players).find(p=>p.name===name).id;
  async function move(page,name,destination){const queue=[[rt.state.players[actorId(name)].nodeRole,[]]],seen=new Set();let steps;while(queue.length){const [at,p]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===destination){steps=p;break;}for(const [a,b]of rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...p,next]]);}}assert.ok(steps);for(const node of steps){await page.locator('#movement').selectOption(node);await page.locator('#move').click();await page.waitForFunction(({name,node})=>JSON.parse(document.querySelector('#state').textContent).players.some(p=>p.name===name&&p.node===node),{name,node});}}
  async function acquire(page,name,type){const item=Object.values(rt.state.items).find(i=>i.typeId===type);await move(page,name,item.nodeRole);await page.locator('#item').selectOption(item.id);await page.locator('#acquire').click();await page.waitForFunction(()=>document.querySelector('#drop').disabled===false);return item.id;}
  await owl.locator('#toggleDarkness').click();await owl.waitForFunction(()=>document.querySelector('#worldInfo').textContent.startsWith('Dark room'));assert.match(await owl.locator('#worldInfo').textContent(),/Map anchors: hall/);
  const kippah=await acquire(owl,'Night Tester','D67');await owl.locator('#wearWorldItem').click();await owl.waitForFunction(()=>!document.querySelector('#removeWorldItem').disabled);
  await owl.locator('#stimulus').selectOption('dread');await owl.locator('#damage').click();await owl.waitForFunction(()=>JSON.parse(document.querySelector('#state').textContent).players.some(p=>p.name==='Night Tester'&&p.sanity===90));assert.equal(rt.state.items[kippah].uses,0);
  await intro.locator('#abilityTarget').selectOption('self');await intro.locator('#useAbility').click();await intro.waitForFunction(()=>document.querySelector('#worldInfo').textContent.includes('Monster can target you: no'));assert.equal(rt.state.players[actorId('Quiet Tester')].professionActions.vanished,true);
  await acquire(intro,'Quiet Tester','D216');await move(intro,'Quiet Tester','spine');await intro.locator('#target').selectOption('anchor:spine');
  const [placed]=await Promise.all([intro.waitForResponse(r=>r.request().method()==='POST'&&r.url().includes('/command')),intro.locator('#use').click()]);assert.equal(placed.status(),200,await placed.text());await intro.waitForFunction(()=>document.querySelector('#use').disabled);
  await intro.locator('#monsterCross').click();for(const page of [owl,intro])await page.waitForFunction(()=>window.__alarmTones.some(t=>t.frequency===880&&t.contextState==='running'));
  await owl.waitForFunction(()=>document.querySelector('#worldInfo').textContent.includes('Revealed: spine'));assert.equal(rt.state.events.filter(e=>e.type==='world-alarm-triggered').length,1);
  for(const page of [owl,intro])assert.equal(await page.evaluate(()=>window.__alarmTones.filter(t=>t.frequency===880).length),1);
  const evidence=path.resolve(__dirname,'../../../../ops/haunt-build/test_runs/browser-world');fs.mkdirSync(evidence,{recursive:true});await owl.locator('#worldControls').screenshot({path:path.join(evidence,'night-owl-world.png')});await intro.screenshot({path:path.join(evidence,'introvert-world-phone.png'),fullPage:true});
  await owl.reload();await owl.waitForFunction(()=>document.querySelector('#worldInfo').textContent.includes('Revealed: spine'));await owl.waitForTimeout(400);assert.equal(await owl.evaluate(()=>window.__alarmTones.length),0);
  assert.deepEqual(errors,[]);for(const page of [owl,intro])assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
});
