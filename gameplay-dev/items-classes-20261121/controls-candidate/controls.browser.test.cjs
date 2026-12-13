'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require('D:/coach-live/node_modules/playwright');
let createSceneServer;try{({createSceneServer}=require('../../server.cjs'));}catch{({createSceneServer}=require('../../../minotaur-scene/server.cjs'));}
const candidate=__dirname;
const scenarios=[
  ['H6-02.light-ritual',2,['D209','D270']],
  ['H7-01.three-seals',3,['D209']],
  ['H9-01.name-and-wards',3,['D209','D279']],
  ['H3-02.no-more-hiding',2,['D209']],
  ['H8-03.high-water',1,[]],
  ['H1-01.burn-the-darkness',1,['D209']]
];
async function harness(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'items-classes-controls-'));
  const source=path.join(root,'candidate');fs.mkdirSync(source);
  for(const name of ['app.mjs','index.html','style.css'])fs.copyFileSync(path.join(candidate,name),path.join(source,name));
  fs.cpSync(path.join(candidate,'dressing'),path.join(source,'dressing'),{recursive:true});
  const server=createSceneServer({port:0,sandboxDataRoot:path.join(root,'data')});
  const browser=await chromium.launch({headless:true});
  t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true});});
  const address=await server.whenReady;
  return {browser,base:`http://127.0.0.1:${address.port}`,source};
}
async function openPage(browser,base,source,run,number){
  const context=await browser.newContext({viewport:{width:1100,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/sandbox/content**',async route=>{
    const pathname=new URL(route.request().url()).pathname;
    const name=pathname==='/sandbox/content'||pathname==='/sandbox/content/'?'index.html':pathname==='/sandbox/content/app.mjs'?'app.mjs':pathname==='/sandbox/content/style.css'?'style.css':pathname.startsWith('/sandbox/content/dressing/')?`dressing/${pathname.split('/').at(-1)}`:null;
    if(!name){await route.continue();return;}
    const file=path.join(source,name);await route.fulfill({status:200,contentType:name.endsWith('.html')?'text/html':name.endsWith('.css')?'text/css':'text/javascript',body:fs.readFileSync(file)});
  });
  await page.goto(`${base}/sandbox/content${run?`?run=${run}`:''}`);
  await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('READY'));
  await page.locator('#name').fill(`Tester${number}`);
  await page.locator('#join').click();
  await page.waitForFunction(name=>JSON.parse(document.querySelector('#state').textContent).players.some(p=>p.name===name),`Tester${number}`);
  return {context,page,errors};
}
async function runOne(browser,base,source,scenario,minimum){
  const pages=[];let first=await openPage(browser,base,source,null,0);pages.push(first);const run=new URL(first.page.url()).searchParams.get('run');
  for(let i=1;i<minimum;i++)pages.push(await openPage(browser,base,source,run,i));
  await first.page.locator('#scenario').selectOption(scenario);
  await first.page.locator('#start').click();
  await first.page.waitForFunction(()=>JSON.parse(document.querySelector('#state').textContent).lifecycle==='RUNNING');
  return {pages,run};
}
test('item and class controls track all six finale rules, inventory, downed and terminal states',async t=>{
  const {browser,base,source}=await harness(t);
  for(const [scenario,minimum,eligible] of scenarios){
    const run=await runOne(browser,base,source,scenario,minimum),page=run.pages[0].page;
    await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('Karen'));
    const rules={D209:eligible.includes('D209'),D270:eligible.includes('D270'),D279:eligible.includes('D279')};
    for(const [typeId,supported] of Object.entries(rules)){
      await page.locator('#item').selectOption(`r2-${typeId.toLowerCase()}-01`);
      const values=await page.locator('#target option').evaluateAll(options=>options.map(option=>option.value).filter(Boolean));
      assert.equal(values.length>0,supported,`${scenario} ${typeId} source eligibility`);
      const detail=await page.locator('#itemInfo').textContent();
      assert.match(detail,/uses remaining/);assert.match(detail,/Sanity cost/);assert.match(detail,/Owner:/);
      if(!supported)assert.match(detail,/no creature|No vampire|No wizard/i);
    }
    const contactValues=await page.locator('#contactTarget option').evaluateAll(options=>options.map(option=>option.value));
    assert.equal(contactValues.includes('boss-contact'),scenario!=='H8-03.high-water');
    if(scenario==='H6-02.light-ritual')assert.ok(contactValues.includes('vampire-bite'));
    else assert.ok(!contactValues.includes('vampire-bite'));
    if(scenario==='H9-01.name-and-wards')assert.ok(contactValues.includes('wizard-door'));
    else assert.ok(!contactValues.includes('wizard-door'));
    await page.locator('#stop').click();await page.waitForFunction(()=>JSON.parse(document.querySelector('#state').textContent).lifecycle==='STOPPED');
    assert.equal(await page.locator('#use').isDisabled(),true,`${scenario} disables item actions after STOP`);
    assert.equal(await page.locator('#replay').isDisabled(),false,`${scenario} keeps replay available`);
    for(const item of run.pages)await item.context.close();
  }
});
test('participant class, slots, live item use and safety controls reflect server state',async t=>{
  const {browser,base,source}=await harness(t),first=await openPage(browser,base,source,null,0);
  const runId=new URL(first.page.url()).searchParams.get('run'),second=await openPage(browser,base,source,runId,1),pages=[first,second],page=first.page;
  await page.locator('#profession').selectOption('profession-4');await page.locator('#selectClass').click();
  await page.locator('#scenario').selectOption('H6-02.light-ritual');await page.locator('#start').click();await page.waitForFunction(()=>JSON.parse(document.querySelector('#state').textContent).lifecycle==='RUNNING');
  await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('Locksmith'));
  assert.match(await page.locator('#participantInfo').textContent(),/0\/2 bag slots/);
  await page.locator('#item').selectOption('r2-d209-01');
  assert.equal(await page.locator('#acquire').isDisabled(),false,'placed Brick at hall can be picked up');
  await page.locator('#acquire').click();await page.waitForFunction(()=>document.querySelector('#itemInfo').textContent.includes('Owner: Tester0'));
  assert.match(await page.locator('#participantInfo').textContent(),/1\/2 bag slots/);
  assert.equal(await page.locator('#use').isDisabled(),false);
  await page.locator('#use').click();await page.waitForFunction(()=>document.querySelector('#itemInfo').textContent.includes('2 uses remaining'));
  assert.equal(await page.locator('#use').isDisabled(),true,'cooldown disables repeat use');
  await page.locator('#damage').click();await page.locator('#damage').click();await page.locator('#damage').click();await page.locator('#damage').click();await page.locator('#damage').click();
  await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('Downed'));
  for(const id of ['acquire','drop','use','contact','move','hold','damage'])assert.equal(await page.locator(`#${id}`).isDisabled(),true,`downed actor disables ${id}`);
  assert.equal(await page.locator('#stop').isDisabled(),false,'STOP remains available to connected downed actor');
  assert.equal(await page.locator('#replay').isDisabled(),false,'replay remains available');
  await page.locator('#stop').click();await page.waitForFunction(()=>JSON.parse(document.querySelector('#state').textContent).lifecycle==='STOPPED');
  assert.equal(await page.locator('#stop').isDisabled(),true);assert.equal(await page.locator('#replay').isDisabled(),false);
  assert.deepEqual(pages.flatMap(x=>x.errors),[]);
  for(const item of pages)await item.context.close();
});

test('disconnected participant loses gameplay actions while replay stays available',async t=>{
  const {browser,base,source}=await harness(t),run=await runOne(browser,base,source,'H6-02.light-ritual',2),page=run.pages[0].page;
  const stateRequest=page.waitForRequest(r=>r.url().includes('/api/run/')&&r.url().endsWith('/state')&&r.method()==='GET');
  const request=await stateRequest,epoch=request.headers()['x-connection-epoch'],runId=new URL(page.url()).searchParams.get('run');
  assert.ok(epoch,'client polls with a connection epoch');
  const result=await page.evaluate(async({runId,epoch})=>{const token=JSON.parse(sessionStorage.getItem(`content:${runId}`)).token;const response=await fetch(`/sandbox/content/api/run/${runId}/disconnect`,{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${token}`},body:JSON.stringify({epoch:Number(epoch)})});return response.status;},{runId,epoch});
  assert.equal(result,200);
  await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('Disconnected'));
  for(const id of ['move','hold','acquire','drop','use','contact','damage','start','selectClass','stop'])assert.equal(await page.locator(`#${id}`).isDisabled(),true,`disconnected actor disables ${id}`);
  assert.equal(await page.locator('#replay').isDisabled(),false);
  for(const item of run.pages)await item.context.close();
});
