'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('D:/coach-live/node_modules/playwright'),{createSceneServer}=require('../../server.cjs');
test('phone controls unlock T3, consume a real item and save a run checkpoint',async t=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'haunt-campaign-browser-'));
  const server=createSceneServer({port:0,sandboxDataRoot:temp}),browser=await chromium.launch({headless:true});
  t.after(async()=>{await browser.close();await server.close();fs.rmSync(temp,{recursive:true,force:true})});
  const address=await server.whenReady,base=`http://127.0.0.1:${address.port}`,errors=[];
  const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/sandbox/content/');await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('READY'));
  await page.locator('#name').fill('Tier Tester');await page.locator('#join').click();await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('Tier Tester'));
  const run=new URL(page.url()).searchParams.get('run');
  const helperContext=await browser.newContext({viewport:{width:390,height:844}}),helper=await helperContext.newPage();
  helper.on('pageerror',e=>errors.push(e.message));await helper.goto(`${base}/sandbox/content/?run=${run}`);
  await helper.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('READY'));
  await helper.locator('#name').fill('Cooperator');await helper.locator('#join').click();
  await helper.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('Cooperator'));
  await page.locator('#profession').selectOption('profession-21');await page.locator('#selectClass').click();await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('Chef'));
  assert.equal(await page.locator('#unlockTier').isDisabled(),true);
  await page.locator('#profileLevel').selectOption('10');await page.locator('#setProfileLevel').click();await page.waitForFunction(()=>document.querySelector('#profileInfo').textContent.includes('Level 10'));
  await page.locator('#unlockTier').click();await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('T2'));
  await page.locator('#unlockTier').click();await page.waitForFunction(()=>document.querySelector('#participantInfo').textContent.includes('T3'));
  await page.locator('#start').click();await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('RUNNING'));
  assert.equal(await page.locator('#setProfileLevel').isDisabled(),true);
  for(let i=0;i<3;i++){await page.locator('#damage').click();await page.waitForFunction(h=>JSON.parse(document.querySelector('#state').textContent).players.some(p=>p.name==='Tier Tester'&&p.hp===h),100-(i+1)*20);}
  for(const node of ['hall-fork']){await page.locator('#movement').selectOption(node);await page.locator('#move').click();await page.waitForFunction(node=>JSON.parse(document.querySelector('#state').textContent).players.some(p=>p.name==='Tier Tester'&&p.node===node),node);}
  await page.locator('#item').selectOption('r2-d198-01');await page.locator('#acquire').click();await page.waitForFunction(()=>!document.querySelector('#use').disabled);await page.locator('#use').click();await page.waitForFunction(()=>JSON.parse(document.querySelector('#state').textContent).players.some(p=>p.name==='Tier Tester'&&p.hp===100));
  await page.locator('#checkpoint').click();await page.waitForFunction(()=>document.querySelector('#checkpointInfo').textContent.startsWith('Saved checkpoint'));
  const evidence=path.resolve(__dirname,'../../../../ops/haunt-build/test_runs/browser-first');fs.mkdirSync(evidence,{recursive:true});await page.screenshot({path:path.join(evidence,'phone-tier3.png'),fullPage:true});
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
});
