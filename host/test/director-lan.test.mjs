import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { openRoom } from './support/wave13-room.mjs';
import { stepClock, walk } from './support/wave14-room.mjs';
import { AWAY, aim, startRun, until } from './support/wave15d-room.mjs';

// Only the host clock is synthetic. Always opt out of real inference in LAN tests.
async function party(t, haunt = 'scarecrow', { enabled = true, investigation = true, port } = {}) {
  const keys = ['HAUNT_DIRECTOR', 'HAUNT_DIRECTOR_MODEL', 'HAUNT_DIRECTOR_PORT'];
  const before = keys.map(key => process.env[key]);
  t.after(() => {
    for (const [i, key] of keys.entries()) {
      if (before[i] === undefined) delete process.env[key];
      else process.env[key] = before[i];
    }
  });
  process.env.HAUNT_DIRECTOR = enabled ? '1' : '0';
  if (port) {
    process.env.HAUNT_DIRECTOR_PORT = String(port);
    process.env.HAUNT_DIRECTOR_MODEL = 'test-local';
  } else delete process.env.HAUNT_DIRECTOR_MODEL;
  const room = await openRoom(t, haunt, { investigation });
  const host = await room.join('Host'), guest = await room.join('Guest');
  return { room, host, guest, phones: [host, guest] };
}

function plan(phone, state, round) {
  const scene = phone.last.caseDirector;
  assert.ok(scene, phone.name + ' should receive ' + state + ' for ' + round);
  assert.deepEqual(Object.keys(scene).sort(), ['beats', 'elapsedMs', 'revision', 'round', 'state']);
  assert.equal(scene.state, state);
  assert.equal(scene.round, round);
  assert.ok(Number.isInteger(scene.revision) && scene.revision > 0 && scene.revision <= 0x7fffffff);
  assert.ok(Number.isInteger(scene.elapsedMs) && scene.elapsedMs >= 0);
  assert.ok(Array.isArray(scene.beats) && scene.beats.length <= 4);
  for (const beat of scene.beats) {
    assert.deepEqual(Object.keys(beat).sort(), ['atMs', 'effect']);
    assert.ok(Number.isInteger(beat.atMs) && beat.atMs > 0);
    assert.ok(['knock', 'footsteps', 'whisper', 'shadow'].includes(beat.effect));
  }
  return scene;
}

async function ready(phone, budget = 3, fields = {}) {
  const receipt = once(phone.room.server.io.sockets.sockets.get(phone.sid), 'directorReady',
    { signal: AbortSignal.timeout(5000) });
  phone.ws.send('42' + JSON.stringify(['directorReady', {
    revision: phone.last.caseDirector.revision, stopGeneration: phone.last.stop.generation, budget, ...fields,
  }]));
  await receipt; // order the guest report before the host's next command
}

async function prepare({ room, host, guest, phones }) {
  await host.phase('begin', 'PREP');
  await guest.wait('both in PREP', () => guest.last.haunt.phase === 'PREP');
  for (const phone of phones) await aim(room, phone, AWAY);
  const preview = plan(host, 'prepare', 'R1');
  assert.deepEqual(plan(guest, 'prepare', 'R1'), preview);
  return preview;
}

async function start({ host, guest }) {
  await host.phase('start', 'R1');
  await guest.wait('both in R1', () => guest.last.haunt.phase === 'R1');
  const live = plan(host, 'live', 'R1');
  assert.deepEqual(plan(guest, 'live', 'R1'), live);
  return live;
}

for (const [reason, haunt, options] of [
  ['feature disabled', 'scarecrow', { enabled: false }],
  ['investigation disabled', 'scarecrow', { investigation: false }],
  ['disabled on an expanded haunt', 'guardian', { enabled: false }],
]) {
  test('Case director stays off with ' + reason, async t => {
    const { host, guest } = await party(t, haunt, options);
    await host.phase('begin', 'PREP');
    await guest.wait('guest PREP', () => guest.last.haunt.phase === 'PREP');
    for (const p of [host, guest]) assert.ok(p.frames.every(f => !('caseDirector' in f)));
  });
}

test('Werewolf without TV keeps the committed scene through STOP, a warm phone and a rejoin', async t => {
  const group = await party(t, 'werewolf');
  const { host, guest, phones, room } = group;
  await host.phase('begin', 'PREP');
  for (const [node, itemId] of [['corner-a', 'silver-blade'], ['hall-fork', 'silver-bolts']]) {
    await walk(host, node);
    await host.command('pickupItem', { itemId }, f => f.haunt.prep.foundIds.includes(itemId));
  }
  const preview = plan(host, 'prepare', 'R1');
  assert.ok(preview.beats.length > 0);
  for (const phone of phones) await ready(phone);
  const live = await start(group);
  assert.equal(live.revision, preview.revision);
  assert.deepEqual(live.beats, preview.beats);
  await stepClock(room, phones, 327);
  const before = plan(guest, 'live', 'R1');
  assert.equal(before.elapsedMs, 327);
  assert.equal((await host.phase('allStop', 'STOPPED')).caseDirector, undefined);
  room.now += 2500;
  assert.deepEqual((await host.phase('resume', 'R1')).caseDirector, before);
  await guest.wait('resume', () => guest.last.haunt.phase === 'R1' && !guest.last.stop.stopped &&
    guest.last.stop.generation === host.last.stop.generation);
  await ready(guest, 0);
  await stepClock(room, phones, 1);
  assert.deepEqual(plan(host, 'live', 'R1'), { ...before, elapsedMs: 328 });
  await guest.disconnect();
  const back = await room.join('Guest', { previous: guest });
  await stepClock(room, [host, back], 1);
  assert.deepEqual(plan(host, 'live', 'R1'), { ...before, elapsedMs: 329 });
});

test('Scarecrow: a solo phone can reconnect without resetting the committed scene', async t => {
  const old = process.env.HAUNT_DIRECTOR;
  process.env.HAUNT_DIRECTOR = '1';
  t.after(() => { if (old === undefined) delete process.env.HAUNT_DIRECTOR; else process.env.HAUNT_DIRECTOR = old; });
  const room = await openRoom(t, 'scarecrow', { investigation: true });
  const lead = await room.join('Solo');
  await lead.phase('begin', 'PREP');
  await aim(room, lead, AWAY);
  await ready(lead);
  await lead.phase('start', 'R1');
  await stepClock(room, [lead], 1000);
  const live = plan(lead, 'live', 'R1');
  assert.ok(live.beats.length);
  await lead.disconnect();
  const back = await room.join('Solo', { previous: lead });
  assert.deepEqual(plan(back, 'live', 'R1'), live);
});

test('Scarecrow: malformed or late reports cannot authorize an unconfirmed phone', async t => {
  const group = await party(t);
  const { room, host, guest, phones } = group;
  const preview = await prepare(group);
  assert.ok(preview.beats.length > 0);
  await ready(host);
  await ready(guest, 4);
  await ready(guest, '3');
  await ready(guest, 3, { revision: preview.revision + 1 });
  await ready(guest, 3, { stopGeneration: guest.last.stop.generation + 1 });
  await ready(guest, 3, { playerId: host.id });
  assert.deepEqual((await start(group)).beats, []);
  await ready(guest);
  await stepClock(room, phones, 500);
  assert.deepEqual(plan(host, 'live', 'R1').beats, []);
});

test('Scarecrow: STOP discards old acknowledgements, a new socket must confirm a new revision', async t => {
  const group = await party(t);
  const { room, host, guest } = group;
  const first = await prepare(group);
  for (const phone of group.phones) await ready(phone);
  await host.phase('allStop', 'STOPPED');
  await host.phase('resume', 'PREP');
  const resumed = plan(host, 'prepare', 'R1');
  assert.notEqual(first.revision, resumed.revision);
  await guest.wait('resumed preparation', () => guest.last.caseDirector?.revision === resumed.revision);
  await ready(guest);
  await guest.disconnect();
  const back = await room.join('Guest', { previous: guest });
  const rejoined = plan(back, 'prepare', 'R1');
  assert.notEqual(rejoined.revision, resumed.revision);
  await host.wait('roster revision', () => host.last.caseDirector?.revision === rejoined.revision);
  await ready(host);
  await ready(back, 3, { revision: resumed.revision });
  for (const phone of [host, back]) await aim(room, phone, AWAY);
  assert.deepEqual((await start({ host, guest: back })).beats, []);
});

test('Scarecrow: weakest phone can choose silence before the first round', async t => {
  const group = await party(t);
  await prepare(group);
  await ready(group.host);
  await ready(group.guest, 0);
  const status = (await group.room.status()).caseDirector;
  assert.equal(status.weakest, 0);
  assert.equal(status.ready, 1);
  assert.deepEqual((await start(group)).beats, []);
});

for (const age of [8000, 8001]) {
  test('Scarecrow: a low budget aged ' + age + ' ms at commit', async t => {
    const group = await party(t);
    const { host, guest, room, phones } = group;
    await prepare(group);
    await ready(guest, 1);
    room.now += age;
    await ready(host);
    for (const phone of phones) await aim(room, phone, AWAY);
    const { beats } = await start(group);
    if (age === 8000) assert.ok(beats.length > 0 && beats.every(b => b.effect !== 'shadow'));
    else assert.deepEqual(beats, []);
  });
}

test('Scarecrow: Kid Mode disables the director despite earlier confirmation', async t => {
  const group = await party(t);
  const { room, host, phones } = group;
  const preview = await prepare(group);
  for (const phone of phones) await ready(phone);
  async function kid(on) {
    const response = await fetch('http://127.0.0.1:' + room.port + '/api/unified/night', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': host.secret },
      body: JSON.stringify({ action: 'kid', on }),
    });
    assert.equal(response.status, 200);
    for (const phone of phones) await phone.wait('Kid Mode', () => phone.last.night.kid === on);
  }
  await kid(true);
  for (const phone of phones) assert.equal(phone.last.caseDirector, undefined);
  await kid(false);
  assert.notEqual(plan(host, 'prepare', 'R1').revision, preview.revision);
  assert.equal((await room.status()).caseDirector.ready, 0);
  await kid(true);
  await host.phase('start', 'R1');
  await stepClock(room, phones, 500);
  for (const phone of phones) assert.equal(phone.last.caseDirector, undefined);
});

async function firstBreak(t, port) {
  const group = await party(t, 'scarecrow', { port });
  const { room, phones } = group;
  await startRun(room, phones);
  for (const phone of phones) await walk(phone, 'mouth');
  await until(room, phones, () => phones.every(p => p.last.haunt.phase === 'BREATHER_1'), 'break', () => AWAY);
  return group;
}

test('Scarecrow: a private deduction survives host loss, host skip commits the ready authored scene', async t => {
  const { host, guest, room } = await firstBreak(t);
  const pending = plan(guest, 'prepare', 'R2');
  const { caseId } = guest.last.investigation;
  const solved = await guest.command('caseAnswer', { caseId, choice: 'b' }, f => f.investigation?.mode === 'result');
  assert.equal(solved.investigation.correct, true);
  await host.disconnect();
  const paused = await guest.snapshot(f => f.haunt.hostPaused, 'paused');
  assert.equal(paused.caseDirector, undefined);
  const back = await room.join('Host', { previous: host });
  await guest.wait('resume', () => !guest.last.haunt.hostPaused && guest.last.caseDirector);
  const resumed = plan(guest, 'prepare', 'R2');
  assert.notEqual(resumed.revision, pending.revision);
  for (const phone of [back, guest]) await ready(phone);
  await back.phase('skipBreather', 'R2');
  await guest.wait('R2', () => guest.last.haunt.phase === 'R2');
  assert.ok(resumed.beats.length > 0);
  assert.deepEqual(plan(guest, 'live', 'R2').beats, resumed.beats);
  assert.equal(guest.last.investigation.correct, true);
  assert.equal(back.last.investigation.correct, undefined);
  assert.ok(!JSON.stringify([host.frames, back.frames, await room.status()]).includes(caseId));
});

async function pendingModel(t) {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.close(); server.closeAllConnections(); });
  const request = once(server, 'request', { signal: AbortSignal.timeout(10_000) });
  const group = await firstBreak(t, server.address().port);
  const [req, res] = await request;
  assert.equal(req.url, '/api/chat');
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const prompt = JSON.parse(Buffer.concat(chunks).toString());
  return { ...group, prompt, res };
}

for (const [command, phase] of [['skipBreather', 'R2'], ['allStop', 'STOPPED']]) {
  test('Scarecrow: ' + command + ' cancels an outstanding local proposal', async t => {
    const { host, guest, res } = await pendingModel(t);
    const closed = once(res, 'close', { signal: AbortSignal.timeout(5000) });
    await host.phase(command, phase);
    await guest.wait(phase, () => guest.last.haunt.phase === phase);
    await closed;
    assert.equal(res.writableEnded, false, 'pending request was aborted before the model could return');
    for (const phone of [host, guest]) assert.deepEqual(phone.last.caseDirector?.beats ?? [], []);
  });
}

test('Scarecrow: a local model can change the preview, timer commits that revision only once', async t => {
  const { room, host, guest, phones, prompt, res } = await pendingModel(t);
  const original = plan(host, 'prepare', 'R2');
  for (const phone of phones) await ready(phone);
  const context = JSON.parse(prompt.messages[1].content);
  assert.equal(context.round, 'R2');
  assert.deepEqual(Object.keys(context).sort(), ['haunt', 'motif', 'plans', 'pressure', 'round', 'setting', 'tv']);
  for (const phone of phones) {
    assert.ok(!JSON.stringify(prompt).includes(phone.last.investigation.caseId));
    assert.ok(!JSON.stringify(prompt).includes(phone.secret));
  }
  const choice = context.plans.find(p => p.budget === 1 && p.beats[0].atMs !== original.beats[0]?.atMs);
  assert.ok(choice);
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ done: true, message: { role: 'assistant', content: JSON.stringify({ id: choice.id }) } }));
  for (const phone of phones) await phone.wait('replacement preview', () =>
    phone.last.caseDirector && phone.last.caseDirector.revision !== original.revision);
  const summary = (await room.status()).caseDirector;
  assert.equal(summary.source, 'model');
  assert.equal(summary.ready, 0, 'prior confirmations cannot authorize the replacement');
  assert.equal(summary.revision, host.last.caseDirector.revision);
  assert.equal(summary.beats, undefined, 'console gets counts only');
  room.now += host.last.haunt.breather.remainingMs - 1000; // the play clock pauses in breaks
  for (const phone of phones) await phone.wait('one second left', () => phone.last.haunt.breather?.remainingMs === 1000);
  const preview = plan(host, 'prepare', 'R2');
  assert.deepEqual(preview.beats, choice.beats);
  for (const phone of phones) await ready(phone);
  await stepClock(room, phones, 1250);
  const live = plan(host, 'live', 'R2');
  assert.equal(live.revision, preview.revision);
  assert.equal(live.elapsedMs, 250);
  assert.ok(live.beats.length > 0);
  assert.deepEqual(plan(guest, 'live', 'R2'), live);
  await stepClock(room, phones, 250);
  assert.deepEqual(plan(host, 'live', 'R2'), { ...live, elapsedMs: 500 });
});
