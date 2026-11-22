'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {chromium}=require('D:/coach-live/node_modules/playwright'),{createSceneServer}=require('../../server.cjs');
const catalog=require('./catalog.cjs');
const ids=['H3-03.the-moult','H4-01.seance-banish','H4-02.noose-cut'];
for(const roomId of ['minotaur-room-a','minotaur-room-b'])test(`Scenario limits and ordinary Moult start: ${roomId}`,async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'scenario-limits-')),server=createSceneServer({port:0,sandboxDataRoot:root}),browser=await chromium.launch({headless:true});
 t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true});});
 const page=await browser.newPage({viewport:{width:390,height:844}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 const base=`http://127.0.0.1:${(await server.whenReady).port}`,dest=path.resolve(__dirname,'../../../../ops/haunt-build/test_runs/browser-scenario-limits');fs.mkdirSync(dest,{recursive:true});
 await page.goto(`${base}/sandbox/content/?room=${roomId}`);await page.waitForFunction(()=>document.querySelector('#status')?.textContent.startsWith('READY'));
 for(const id of ids){
  const scenario=catalog.scenarios.find(s=>s.id===id);assert.ok(scenario?.limits);assert.equal(scenario.instructions,undefined);
  await page.locator('#scenario').selectOption(id);const info=page.locator('#scenarioInfo');await info.scrollIntoViewIfNeeded();assert.equal(await info.isVisible(),true);
  const rendered=await info.textContent();assert.equal(rendered,`${scenario.source} | ${scenario.status}. ${scenario.limits}`);assert.doesNotMatch(rendered,/imp AI\/combat/i);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:path.join(dest,`${roomId}-${id}.png`)});
 }
 await page.locator('#scenario').selectOption(ids[0]);await page.locator('#name').fill('Moult Reader');const [join]=await Promise.all([page.waitForResponse(r=>r.url().endsWith('/join')),page.locator('#join').click()]);assert.equal(join.status(),201);
 const run=new URL(page.url()).searchParams.get('run'),rt=server.contentManager.runs.get(run).runtime;
 assert.equal(rt.state.extensions?.webHaunts,undefined);
 const [start]=await Promise.all([page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/command')),page.locator('#start').click()]);assert.equal(start.status(),200,await start.text());
 await page.waitForFunction(()=>document.querySelector('#status').textContent.startsWith('RUNNING'));assert.equal(rt.state.lifecycle,'RUNNING');assert.equal(rt.state.scenarioId,ids[0]);assert.equal(rt.state.extensions?.webHaunts,undefined);
 await page.locator('#scenarioInfo').scrollIntoViewIfNeeded();await page.screenshot({path:path.join(dest,`${roomId}-moult-running.png`)});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
});
