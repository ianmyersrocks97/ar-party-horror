'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {chromium}=require('../../../test-playwright.cjs');
const {createSceneServer}=require('../../server.cjs');
const evidenceRoot=path.resolve(__dirname,'../../../full-roster-20261121/evidence');
async function screenshot(page,name){fs.mkdirSync(evidenceRoot,{recursive:true});await page.screenshot({path:path.join(evidenceRoot,name),fullPage:true});}
async function harness(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'roster-item-controls-'));
  const server=createSceneServer({port:0,sandboxDataRoot:path.join(root,'data')});
  const browser=await chromium.launch({headless:true});
  t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true});});
  const address=await server.whenReady;
  return {browser,base:`http://127.0.0.1:${address.port}`};
}
async function openPage(browser,base,run,name){
  const context=await browser.newContext({viewport:{width:1100,height:900}}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(`${base}/sandbox/content${run?`?run=${run}`:''}`);
  await page.waitForFunction(()=>document.querySelector('#status')?.textContent.includes('READY'),null,{timeout:10000});
  await page.locator('#name').fill(name);await page.locator('#join').click();
  await page.waitForFunction(who=>JSON.parse(document.querySelector('#state').textContent).players.some(player=>player.name===who),name);
  return {context,page,errors};
}
async function moveTo(page,name,dest){
  const room=await page.evaluate(()=>window.__contentDebug.getRoom()),edges=room.graph.edges,roles=await page.locator('#movement option').evaluateAll(options=>options.map(option=>option.value));
  const start=(await page.evaluate(()=>JSON.parse(document.querySelector('#state').textContent))).players.find(player=>player.name===name).node;
  const queue=[[start,[]]],seen=new Set([start]);let path;
  while(queue.length){const [current,steps]=queue.shift();if(current===dest){path=steps;break;}for(const [a,b] of edges){const next=a===current?b:b===current?a:null;if(next&&roles.includes(next)&&!seen.has(next)){seen.add(next);queue.push([next,[...steps,next]]);}}}
  assert.ok(path,`route from ${start} to ${dest}`);
  for(const role of path){await page.locator('#movement').selectOption(role);await page.locator('#move').click();await page.waitForFunction(({name,role})=>JSON.parse(document.querySelector('#state').textContent).players.find(player=>player.name===name)?.node===role,{name,role});}
}
async function hurt(page,name,kind,count){await page.locator('#stimulus').selectOption(kind);for(let i=0;i<count;i++){const before=await page.evaluate(({name,kind})=>JSON.parse(document.querySelector('#state').textContent).players.find(player=>player.name===name)[kind==='health'?'hp':'sanity'],{name,kind});await page.locator('#damage').click();await page.waitForFunction(({name,kind,before})=>{const p=JSON.parse(document.querySelector('#state').textContent).players.find(player=>player.name===name);return (kind==='health'?p.hp:p.sanity)<before;},{name,kind,before});}}

test('full roster search labels nonselectable entries and expands rules only when requested',async t=>{
  const {browser,base}=await harness(t),participant=await openPage(browser,base,null,'RosterTester'),page=participant.page;
  await page.locator('#fullRoster > details').evaluate(details=>details.open=true);
  await page.waitForFunction(()=>!document.querySelector('#rosterSummary').textContent.startsWith('Loading'));
  const {unsupported,dropped,professions}=await page.evaluate(async()=>{
    const roster=await (await fetch('/sandbox/content/api/roster')).json();
    const candidates=roster.items.filter(item=>item.playable===false&&!['dropped','superseded'].includes(item.scope));
    return {
      unsupported:candidates.find(item=>item.rules)||candidates[0],
      dropped:roster.items.find(item=>item.scope==='dropped'&&item.playable===false),
      professions:roster.professions.filter(entry=>entry.playable===true)
        .map(entry=>({id:entry.id,tiers:entry.runtimeCoverage.availableTiers})),
    };
  });
  assert.ok(unsupported,'source roster includes an item that is not implemented');
  assert.ok(dropped,'source roster also preserves dropped items');
  await page.locator('#rosterKind').selectOption('items');
  for(const [item,label] of [[dropped,'Dropped'],[unsupported,unsupported.rules?'Not implemented':'Needs rules']]){
    await page.locator('#rosterSearch').fill(item.id);
    const row=page.locator('#rosterResults li').filter({has:page.getByText(`${item.name} | ${item.id}`,{exact:true})});
    assert.equal(await row.locator('span').textContent(),label);
    assert.equal(await row.locator('button,select,input,a').count(),0,'roster rows are informational and cannot be selected');
    if(item.rules){
      const disclosure=row.locator('details');
      assert.equal(await disclosure.count(),1);
      assert.equal(await disclosure.evaluate(details=>details.open),false);
      if(item===unsupported){
        await disclosure.locator('summary').click();
        assert.equal(await disclosure.locator('pre').isVisible(),true);
        assert.ok((await disclosure.locator('pre').textContent()).trim().length>0);
        await screenshot(page,'roster-item-rules-desktop.png');
      }
    }
  }
  await page.locator('#rosterKind').selectOption('professions');await page.locator('#rosterSearch').fill('');await page.locator('#rosterStatus').selectOption('playable');
  const expected=new Map(professions.map(({id,tiers})=>[id,`Lab class | T${tiers.join('/T')}`]));
  assert.ok(professions.length>0);
  assert.equal(expected.size,professions.length,'playable profession IDs in the source are unique');
  const seen=new Set(),pageSize=50,pages=Math.ceil(expected.size/pageSize);
  const next=page.locator('#rosterNext'),previous=page.locator('#rosterPrevious');
  for(let index=0;index<pages;index++){
    const start=index*pageSize,end=Math.min(start+pageSize,expected.size);
    assert.equal(await page.locator('#rosterPage').textContent(),`${start+1} to ${end} of ${expected.size} | page ${index+1}/${pages}`);
    assert.equal(await previous.isDisabled(),index===0);
    assert.equal(await next.isDisabled(),index===pages-1);
    const rows=await page.locator('#rosterResults li').evaluateAll(cards=>cards.map(card=>({
      id:card.querySelector('strong').textContent.split(' | ').at(-1),
      badges:[...card.querySelectorAll('span.roster-playable')].map(badge=>badge.textContent),
    })));
    assert.equal(rows.length,end-start);
    for(const {id,badges} of rows){
      assert.ok(expected.has(id),`unexpected playable profession ${id}`);
      assert.ok(!seen.has(id),`duplicate profession ${id} on page ${index+1}`);
      assert.deepEqual(badges,[expected.get(id)],`playable tier badge for ${id}`);
      seen.add(id);
    }
    if(index+1<pages)await next.click();
  }
  assert.deepEqual(seen,new Set(expected.keys()),'all playable professions render across the pages');
  assert.deepEqual(participant.errors,[]);await participant.context.close();
});

test('item controls preserve dynamic placements while Chef food healing and Baker ability work in one run',async t=>{
  const {browser,base}=await harness(t),first=await openPage(browser,base,null,'Baker'),runId=new URL(first.page.url()).searchParams.get('run'),second=await openPage(browser,base,runId,'Chef'),pages=[first,second],page=first.page,chef=second.page;
  const catalog=await page.evaluate(async()=>{const response=await fetch('/sandbox/content/api/catalog');return response.json();}),layout=await page.evaluate(()=>window.__contentDebug.getLayout()),markers=await page.evaluate(()=>window.__contentDebug.getMarkers().map(marker=>marker.id));
  assert.equal(markers.length,layout.instances.length,'all catalog layout instances render');
  assert.equal(new Set(layout.instances.map(item=>item.typeId)).size,catalog.itemTypes.length,'each catalog item type has a placed marker');
  for(const id of ['D218','D221','D228','D231','D233','D255','D258','D271','D283','D172','D183','D198','D199'])assert.ok(markers.includes(`r2-${id.toLowerCase()}-01`),`marker ${id} is present`);
  await page.locator('#profession').selectOption('profession-22');await page.locator('#selectClass').click();await page.waitForFunction(()=>document.querySelector('#participantInfo').dataset.classId==='profession-22');
  await chef.locator('#profession').selectOption('profession-21');await chef.locator('#selectClass').click();await chef.waitForFunction(()=>document.querySelector('#participantInfo').dataset.classId==='profession-21');
  await page.locator('#scenario').selectOption('H6-02.light-ritual');await page.locator('#start').click();
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#state').textContent).lifecycle==='RUNNING');
  const food=layout.instances.find(item=>item.typeId==='D198'),share=layout.instances.find(item=>item.typeId==='D228');assert.ok(food&&share);
  await moveTo(page,'Baker',food.nodeRole);await moveTo(chef,'Chef',food.nodeRole);
  await page.waitForFunction(node=>JSON.parse(document.querySelector('#state').textContent).players.every(player=>player.node===node),food.nodeRole);
  for(const [id,target] of [['D172','anchor-group'],['D183','player:'],['D198','self'],['D199','player:']]){await page.locator('#item').selectOption(`r2-${id.toLowerCase()}-01`);const options=await page.locator('#target option').evaluateAll(items=>items.map(option=>option.value));assert.ok(options.includes(target)||target==='player:'&&options.some(value=>value.startsWith('player:')),`${id} exposes its applicable target`);}
  await hurt(chef,'Chef','health',2);await chef.locator('#item').selectOption('r2-d198-01');await chef.waitForFunction(()=>!document.querySelector('#acquire').disabled);await chef.locator('#acquire').click();await chef.waitForFunction(()=>document.querySelector('#itemInfo').textContent.includes('Owner: Chef'));
  const chefBeforeFood=await chef.evaluate(()=>JSON.parse(document.querySelector('#state').textContent).players.find(player=>player.name==='Chef').hp);await chef.locator('#target').selectOption('self');await chef.locator('#use').click();
  await chef.waitForFunction(hp=>JSON.parse(document.querySelector('#state').textContent).players.find(player=>player.name==='Chef').hp===Math.min(100,hp+40),chefBeforeFood);
  await hurt(chef,'Chef','health',2);
  const abilityBefore=await chef.evaluate(()=>JSON.parse(document.querySelector('#state').textContent).players.find(player=>player.name==='Chef').hp);
  await page.waitForFunction(()=>[...document.querySelector('#abilityTarget').options].some(option=>option.value.startsWith('player:')));
  const abilityTarget=await page.locator('#abilityTarget option[value^="player:"]').first().getAttribute('value');await page.locator('#abilityTarget').selectOption(abilityTarget);assert.equal(await page.locator('#useAbility').isDisabled(),false);await page.locator('#useAbility').click();
  await chef.waitForFunction(hp=>JSON.parse(document.querySelector('#state').textContent).players.find(player=>player.name==='Chef').hp===hp+10,abilityBefore);
  await page.waitForFunction(()=>document.querySelector('#abilityInfo').textContent.includes('Uses this haunt: 1/1'));
  await page.waitForFunction(()=>document.querySelector('#abilityInfo').textContent.includes('Latest result:'));
  await screenshot(page,'baker-ability-desktop.png');
  await moveTo(page,'Baker',share.nodeRole);await moveTo(chef,'Chef',share.nodeRole);await hurt(chef,'Chef','health',1);await hurt(chef,'Chef','sanity',1);
  await page.locator('#item').selectOption('r2-d228-01');await page.waitForFunction(()=>!document.querySelector('#acquire').disabled);await page.locator('#acquire').click();await page.waitForFunction(()=>document.querySelector('#itemInfo').textContent.includes('Owner: Baker'));
  const beforeShare=await chef.evaluate(()=>{const p=JSON.parse(document.querySelector('#state').textContent).players.find(player=>player.name==='Chef');return {hp:p.hp,sanity:p.sanity};});
  await page.waitForFunction(()=>[...document.querySelector('#target').options].some(option=>option.value.startsWith('player:')));const shareTarget=await page.locator('#target option[value^="player:"]').first().getAttribute('value');await page.locator('#target').selectOption(shareTarget);await page.locator('#use').click();
  await chef.waitForFunction(({hp,sanity})=>{const p=JSON.parse(document.querySelector('#state').textContent).players.find(player=>player.name==='Chef');return p.hp===Math.min(100,hp+20)&&p.sanity===Math.min(100,sanity+10);},beforeShare);
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(150);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'390px layout has no horizontal overflow');await screenshot(page,'baker-ability-mobile-390.png');
  assert.deepEqual(pages.flatMap(item=>item.errors),[]);for(const item of pages)await item.context.close();
});
