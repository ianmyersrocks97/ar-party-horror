'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { chromium } = require(require.resolve('playwright', { paths: ['C:/coach-live', 'D:/coach-live'] }));
const { createSceneServer } = require('../../server.cjs');
const C = require('./catalog.cjs'), P = require('./progression.cjs');

for (const roomId of ['minotaur-room-a', 'minotaur-room-b']) test(`gated Pastoral Care native 390px hold, privacy and saved retry: ${roomId}`, async t => {
  const fixture = { ...P.DATA.professions.find(p => p.id === 'profession-91'), availableTiers: [1, 2, 3] };
  assert.equal(C.professions.some(p => p.id === fixture.id), false);
  C.professions.push(fixture);
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'faith-phone-'));
  const baseEvidence = path.resolve(__dirname, '../../../../ops/haunt-build/test_runs/sol-p010-native-client-review-20261129/browser');
  fs.mkdirSync(baseEvidence, { recursive: true });
  const evidence = fs.mkdtempSync(path.join(baseEvidence, `${roomId}-`));
  const server = createSceneServer({ port: 0, sandboxDataRoot: temp });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage(), errors = [];
  await context.tracing.start({ screenshots: true, snapshots: true });
  page.on('pageerror', e => errors.push(e.message));
  t.after(async () => {
    await context.tracing.stop({ path: path.join(evidence, 'trace.zip') });
    await browser.close(); await server.close();
    C.professions.splice(C.professions.indexOf(fixture), 1);
    assert.ok(path.resolve(temp).startsWith(path.resolve(os.tmpdir()) + path.sep));
    fs.rmSync(temp, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${(await server.whenReady).port}`;
  await page.goto(`${base}/sandbox/content/?room=${roomId}`);
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.startsWith('READY'));
  const waitCommand = type => page.waitForResponse(r => r.url().endsWith('/command') && r.request().postDataJSON()?.type === type);
  async function clickCommand(selector, type) {
    const pending = waitCommand(type); await page.locator(selector).click();
    const response = await pending; assert.equal(response.status(), 200, await response.text()); return response;
  }
  const joining = page.waitForResponse(r => r.url().endsWith('/join'));
  await page.locator('#name').fill('Care leader'); await page.locator('#join').click();
  const joined = await (await joining).json(), run = new URL(page.url()).searchParams.get('run');
  async function join(name) {
    const r = await fetch(`${base}/sandbox/content/api/run/${run}/join`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }) });
    assert.equal(r.status, 201); return r.json();
  }
  const recipient = await join('Downed teammate'), peer = await join('Other teammate');
  await page.locator('#profession').selectOption('profession-91'); await clickCommand('#selectClass', 'class');
  await clickCommand('#start', 'start');
  let rt = server.contentManager.runs.get(run).runtime, now = Date.now(); rt.now = () => now;
  const leader = rt.state.players[joined.actor]; leader.progression.playerLevel = 10;
  for (const tier of [2, 3]) leader.progression = P.unlockTier(leader.progression, leader.classId, tier);
  leader.professionTier = 3;
  rt.state.players[recipient.actor].health = 0; rt.state.players[recipient.actor].sanity = 95;
  rt.command({ actor: joined.actor, commandId: 'fixture-fear', generation: rt.state.generation, type: 'world', payload: { action: 'apply-status', data: { durationMs: 30000, subjectId: recipient.actor, subjectType: 'player', type: 'fear' } } });
  const role = `pastoral-care:${recipient.actor}`;
  await page.waitForFunction(role => [...document.querySelector('#holdRole').options].some(o => o.value === role), role);
  await page.locator('#holdRole').selectOption(role);
  await page.waitForFunction(() => !document.querySelector('#hold').disabled);
  await page.locator('#hold').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(evidence, 'ready.png') });
  async function startHold(pointer = false) {
    const pending = waitCommand('begin');
    if (pointer) { const box = await page.locator('#hold').boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); }
    else { await page.locator('#hold').focus(); await page.keyboard.down('Space'); }
    const response = await pending; assert.equal(response.status(), 200, await response.text());
    return { ...rt.state.objective.holds[joined.actor] };
  }
  async function renewAt(at) {
    const pending = waitCommand('renew'); now = at;
    const response = await pending; assert.equal(response.status(), 200, await response.text());
  }
  // Releasing the real keyboard hold cannot bank partial progress.
  const first = await startHold(); await renewAt(first.startedAt + 1000);
  const release = waitCommand('release'); await page.keyboard.up('Space'); assert.equal((await release).status(), 200);
  assert.equal(rt.state.players[recipient.actor].sanity, 95);
  assert.equal(rt.state.professionFaithLeader.receipts.length, 0);
  const second = await startHold(); assert.ok(second.seq > first.seq);
  for (const elapsed of [1000, 1999, 2999]) await renewAt(second.startedAt + elapsed);
  assert.equal(rt.state.players[recipient.actor].sanity, 95);
  await page.waitForFunction(() => document.querySelector('#pastoralCareInfo').textContent.includes('2999/3000'));
  const completed = waitCommand('confirm'); now = second.startedAt + 3000;
  await page.waitForFunction(() => document.querySelector('#pastoralCareInfo').textContent.includes('+5 Sanity'));
  const paidCommand = (await completed).request().postDataJSON();
  await page.keyboard.up('Space');
  assert.equal(rt.state.players[recipient.actor].sanity, 100); assert.equal(rt.state.players[recipient.actor].health, 0);
  assert.equal(rt.state.professionFaithLeader.receipts.length, 1);
  assert.equal(rt.state.professionFaithLeader.receipts[0].clearedType, 'fear');
  await page.screenshot({ path: path.join(evidence, 'completed.png') });
  function headers(identity, epoch = identity?.epoch) { return identity ? { authorization: `Bearer ${identity.token}`, 'x-connection-epoch': String(epoch) } : {}; }
  async function state(identity, epoch) { const r = await fetch(`${base}/sandbox/content/api/run/${run}/state`, { headers: headers(identity, epoch) }); assert.equal(r.status, 200); return (await r.json()).state; }
  for (const identity of [null, peer]) {
    const view = await state(identity);
    assert.equal(view.professionFaithLeader, undefined);
    assert.equal(view.players[joined.actor].faithLeader, undefined);
    assert.equal(view.players[recipient.actor].faithLeader, undefined);
    assert.equal(JSON.stringify(view).includes('clearedType'), false);
  }
  const targetView = await state(recipient);
  assert.equal(targetView.players[recipient.actor].faithLeader.results[0].clearedType, 'fear');
  assert.equal((await state(joined, 999)).players[joined.actor].faithLeader, undefined);
  const stale = await fetch(`${base}/sandbox/content/api/run/${run}/command`, { method: 'POST', headers: { ...headers(joined, 999), 'content-type': 'application/json' }, body: JSON.stringify(paidCommand) });
  assert.equal(stale.status, 401); assert.equal(rt.state.professionFaithLeader.receipts.length, 1);
  const saving = page.waitForResponse(r => r.url().endsWith('/checkpoint'));
  await page.locator('#checkpoint').click(); assert.equal((await saving).status(), 200);
  const previous = rt; server.contentManager.runs.delete(run);
  const resuming = page.waitForResponse(r => r.url().endsWith('/resume'));
  await page.reload(); const resumed = await (await resuming).json(); joined.epoch = resumed.epoch;
  await page.waitForFunction(() => document.querySelector('#pastoralCareInfo').textContent.includes('+5 Sanity'));
  rt = server.contentManager.runs.get(run).runtime; assert.notEqual(rt, previous);
  rt.now = () => now;
  assert.deepEqual(rt.state.objective.holds, {});
  assert.equal(rt.state.professionFaithLeader.receipts.length, 1);
  const reconnect = await fetch(`${base}/sandbox/content/api/run/${run}/resume`, { method: 'POST', headers: { ...headers(recipient), 'content-type': 'application/json' }, body: '{}' });
  assert.equal(reconnect.status, 200); recipient.epoch = (await reconnect.json()).epoch;
  const retry = await fetch(`${base}/sandbox/content/api/run/${run}/command`, { method: 'POST', headers: { ...headers(joined), 'content-type': 'application/json' }, body: JSON.stringify(paidCommand) });
  assert.equal(retry.status, 200); assert.equal(rt.state.professionFaithLeader.receipts.length, 1);
  const reused = await fetch(`${base}/sandbox/content/api/run/${run}/command`, { method: 'POST', headers: { ...headers(joined), 'content-type': 'application/json' },
    body: JSON.stringify({ ...paidCommand, type: 'begin', commandId: 'reused-input-after-resume', payload: { role, holdId: 'reused-input', seq: second.seq } }) });
  assert.equal(reused.status, 400); assert.equal(rt.state.professionFaithLeader.receipts.length, 1);
  await page.waitForFunction(role => [...document.querySelector('#holdRole').options].some(o => o.value === role), role);
  await page.locator('#holdRole').selectOption(role); await page.locator('#hold').scrollIntoViewIfNeeded();
  const fresh = await startHold(true); assert.ok(fresh.seq > second.seq, 'reload must preserve consumed input floor');
  for (const elapsed of [1000, 2000]) await renewAt(fresh.startedAt + elapsed);
  now = fresh.startedAt + 3000;
  await page.waitForFunction(() => document.querySelector('#pastoralCareInfo').textContent.includes('+0 Sanity'));
  await page.mouse.up(); assert.equal(rt.state.professionFaithLeader.receipts.length, 2);
  await clickCommand('#stop', 'stop'); assert.equal(rt.state.lifecycle, 'STOPPED');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  assert.deepEqual(errors, []);
  fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify({ roomId, viewport: 390, physicalPhone: false, sourceTier: 3, nativeKeyboardAndPointer: true, paidReceipts: 2, reloadInputSequence: fresh.seq, priorSequence: second.seq, privacy: 'actor/recipient/peer/anonymous/stale epoch checked', errors }, null, 2));
});
