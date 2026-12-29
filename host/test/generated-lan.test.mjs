import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { openRoom } from './support/wave13-room.mjs';
import { stepClock, walk } from './support/wave14-room.mjs';
import { tick } from './support/wave15-room.mjs';
import { AWAY, aim, objective, until } from './support/wave15d-room.mjs';

const recipe = { cause: 'both', light: 'lit', eye: 'unseen', first: 1, second: 2, retry: 'eye' };
const interaction = { id: 'hayloft', calm: 'whisper', alarm: 'knock', delay: 2 };

async function statusWhen(room, matches) {
  const deadline = AbortSignal.timeout(5000);
  for (;;) {
    const { caseDirector } = await room.status();
    if (matches(caseDirector)) return caseDirector;
    assert.ok(!deadline.aborted, 'unexpected director state ' + JSON.stringify(caseDirector));
    await wait(25);
  }
}

// Hold each real loopback request until the test chooses to answer or cross a phase boundary.
async function prepare(t) {
  const calls = [];
  const server = createServer((req, res) => calls.push({ req, res }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const env = {
    HAUNT_GENERATE: '1', HAUNT_DIRECTOR: '1',
    HAUNT_DIRECTOR_MODEL: 'test-local', HAUNT_DIRECTOR_PORT: String(server.address().port),
  };
  const saved = Object.keys(env).map(k => [k, process.env[k]]);
  t.after(() => {
    server.close();
    server.closeAllConnections();
    for (const [k, v] of saved) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  Object.assign(process.env, env);
  const room = await openRoom(t, 'scarecrow', { investigation: true });
  const host = await room.join('LeadLanTester'), guest = await room.join('GuestLanTester');
  const phones = [host, guest];
  async function request(index) {
    if (!calls[index]) await once(server, 'request', { signal: AbortSignal.timeout(5000) });
    assert.equal(calls.length, index + 1, 'one request per preparation period');
    const { req, res } = calls[index];
    assert.equal(req.url, '/api/chat');
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    for (const p of phones) {
      for (const value of [p.secret, p.name, p.sid, p.last.investigation?.caseId].filter(Boolean))
        assert.ok(!body.includes(value), 'private seat data sent to model');
    }
    const prompt = JSON.parse(body);
    const payload = JSON.parse(prompt.messages[1].content);
    assert.deepEqual(Object.keys(payload).sort(), index === 0
      ? ['first', 'haunt', 'inspiration', 'second'] : ['haunt', 'motif', 'plans', 'pressure', 'round', 'setting', 'tv']);
    return { res, payload, reply(value) {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ done: true, message: { role: 'assistant', content: JSON.stringify(value) } }));
    } };
  }
  await host.phase('begin', 'PREP');
  await guest.wait('PREP', () => guest.last.haunt.phase === 'PREP');
  for (const phone of phones) await aim(room, phone, AWAY);
  return { room, phones, host, guest, calls, request, puzzle: await request(0) };
}

async function firstBreak({ room, phones, host, request }) {
  await host.phase('start', 'R1');
  await tick(room, phones);
  for (const phone of phones) await walk(phone, 'mouth');
  await until(room, phones, () => phones.every(p => p.last.haunt.phase === 'BREATHER_1'), 'break', () => AWAY);
  return request(1);
}

async function answer(phone, label, correct) {
  const { caseId, options } = phone.last.investigation;
  const choice = options.find(o => o.label === label)?.id;
  assert.ok(choice, 'expected option ' + label);
  const f = await phone.command('caseAnswer', { caseId, choice }, f => f.investigation?.mode === 'result');
  assert.equal(f.investigation.correct, correct);
  return f.investigation;
}

async function ready({ room, phones }, budget = 3) {
  for (const p of phones) {
    const receipt = once(room.server.io.sockets.sockets.get(p.sid), 'directorReady',
      { signal: AbortSignal.timeout(5000) });
    p.ws.send('42' + JSON.stringify(['directorReady', {
      revision: p.last.caseDirector.revision, stopGeneration: p.last.stop.generation, budget,
    }]));
    await receipt;
  }
}

async function runTimer(group, budget = 3) {
  const { room, host, phones } = group;
  room.now += host.last.haunt.breather.remainingMs - 1000;
  for (const p of phones) await p.wait('last second', () => p.last.haunt.breather?.remainingMs === 1000);
  await ready(group, budget);
  await stepClock(room, phones, 1250);
}

async function propose(group, call, id) {
  const { room, host, guest, phones } = group;
  const plan = call.payload.plans.find(p => p.id === id);
  assert.ok(plan);
  call.reply({ ...interaction, id });
  const summary = await statusWhen(room, s => s.interaction === 'model');
  for (const p of phones)
    await p.wait('preview', () => p.last.caseDirector?.revision === summary.revision);
  assert.deepEqual(host.last.caseDirector, guest.last.caseDirector, 'preview cannot reveal answers');
  assert.equal(summary.beats, undefined);
  return plan.beats;
}

function checkReaction(phone, original, effect) {
  const live = phone.last.caseDirector;
  assert.equal(live.state, 'live');
  assert.equal(live.elapsedMs, 250);
  assert.deepEqual(Object.keys(live).sort(), ['beats', 'elapsedMs', 'revision', 'round', 'state']);
  const opening = original.findIndex(b => b.effect !== 'shadow');
  assert.deepEqual(live.beats, original.map((b, i) => effect && i === opening
    ? { atMs: b.atMs + interaction.delay * 200, effect } : b));
}

test('Generated case: two private reactions, then recall vs retry and a neutral unanswered turn',
  { timeout: 60000 }, async t => {
    const group = await prepare(t);
    const { room, phones, host, guest, puzzle, calls } = group;
    puzzle.reply(recipe);
    await statusWhen(room, s => s.puzzle === 'model');
    const next = await firstBreak(group);
    const a = host.last.investigation, b = guest.last.investigation;
    assert.notEqual(a.caseId, b.caseId);
    assert.equal(a.title, 'The hare');
    for (const note of [a, b]) {
      assert.equal(note.mode, 'question');
      assert.equal(note.cards.length, 4);
      for (const c of note.cards) assert.equal(c.moved, c.lit && !c.watched);
      for (const key of ['correct', 'rule', 'answer', 'recipe', 'feedback']) assert.ok(!(key in note));
    }
    const hit = await answer(host, 'Lit AND unseen', true);
    const miss = await answer(guest, b.options.find(o => o.label !== 'Lit AND unseen').label, false);
    const beats = await propose(group, next, 'hayloft');
    await runTimer(group);
    checkReaction(host, beats, 'whisper');
    checkReaction(guest, beats, 'knock');
    assert.equal(host.last.investigation.correct, true);
    assert.equal(guest.last.investigation.correct, false);
    const live = host.last.caseDirector;
    await host.phase('allStop', 'STOPPED');
    assert.equal(host.last.caseDirector, undefined);
    assert.deepEqual((await host.phase('resume', 'R2')).caseDirector, live);
    await guest.wait('guest resumed', () => guest.last.stop.generation === host.last.stop.generation &&
      guest.last.haunt.phase === 'R2');
    checkReaction(guest, beats, 'knock');

    await objective(room, phones, 'Cut');
    await until(room, phones, () => phones.every(p => p.last.haunt.phase === 'BREATHER_2'), 'second break');
    const last = await group.request(2);
    assert.equal(host.last.investigation.title, 'The raven');
    assert.equal(host.last.investigation.cards.length, 0);
    assert.equal(guest.last.investigation.cards.length, 4);
    assert.notEqual(host.last.investigation.prompt, guest.last.investigation.prompt);
    await answer(host, 'Snuff the candle', true);
    const finalBeats = await propose(group, last, 'straw-rustle');
    await runTimer(group);
    checkReaction(host, finalBeats, 'whisper');
    checkReaction(guest, finalBeats, undefined);
    assert.equal(guest.last.investigation.correct, undefined);
    assert.equal(calls.length, 3);
    const admin = await room.status();
    for (const [note, other] of [[hit, guest], [miss, host]]) {
      const exposed = JSON.stringify([admin, other.frames, last.payload]);
      assert.ok(!exposed.includes(note.caseId));
      assert.ok(!exposed.includes(note.feedback));
    }
  });

test('A verified puzzle survives PREP STOP and rejoin, then host skip gives each answer its authored reaction', async t => {
  const group = await prepare(t);
  const { room, host, phones, calls } = group;
  group.puzzle.reply(recipe);
  const first = await statusWhen(room, s => s.puzzle === 'model');
  await host.phase('allStop', 'STOPPED');
  await host.phase('resume', 'PREP');
  const resumed = await statusWhen(room, s => s.revision !== first.revision);
  assert.equal(resumed.puzzle, 'model');
  assert.equal(resumed.planning, false);

  const previous = group.guest;
  await previous.disconnect();
  const guest = await room.join(previous.name, { previous });
  phones[1] = group.guest = guest;
  const rejoined = await statusWhen(room, s => s.revision !== resumed.revision);
  assert.equal(rejoined.puzzle, 'model');
  assert.equal(rejoined.planning, false);
  for (const p of phones) await aim(room, p, AWAY);
  const pending = await firstBreak(group);
  assert.equal(calls.length, 2, 'recovery must not prompt the model for another puzzle');
  assert.equal(guest.last.investigation.title, 'The hare');
  await answer(host, 'Lit AND unseen', true);
  await answer(guest, guest.last.investigation.options.find(o => o.label !== 'Lit AND unseen').label, false);
  const base = host.last.caseDirector.beats;
  await ready(group);
  const closed = once(pending.res, 'close', { signal: AbortSignal.timeout(5000) });
  await host.phase('skipBreather', 'R2');
  await guest.wait('R2', () => guest.last.haunt.phase === 'R2');
  await closed;
  assert.equal(pending.res.writableEnded, false);
  assert.equal((await room.status()).caseDirector.interaction, 'authored');
  for (const [phone, effect] of [[host, 'whisper'], [guest, 'knock']]) {
    const live = phone.last.caseDirector.beats;
    assert.equal(live[0].effect, effect);
    assert.deepEqual(live.slice(1), base.slice(1));
  }
});

test('Starting R1 aborts unfinished puzzle generation, skipping R2 preparation cancels its reaction', async t => {
  const group = await prepare(t);
  const { host, puzzle } = group;
  const aborted = once(puzzle.res, 'close', { signal: AbortSignal.timeout(10000) });
  const [next] = await Promise.all([firstBreak(group), aborted]);
  assert.equal(puzzle.res.writableEnded, false);
  assert.equal(host.last.investigation.title, 'The stitched crow');
  const closed = once(next.res, 'close', { signal: AbortSignal.timeout(5000) });
  await host.phase('skipBreather', 'R2');
  await closed;
  assert.equal(next.res.writableEnded, false);
  assert.equal(host.last.investigation.correct, undefined);
  await group.guest.wait('R2', () => group.guest.last.haunt.phase === 'R2');
  for (const phone of group.phones) assert.deepEqual(phone.last.caseDirector.beats, [],
    'unanswered puzzle and unconfirmed phones must not synthesize a reaction');
});

test('A quiet plan stays silent for a wrong answer and an unanswered puzzle even with both phones ready', async t => {
  const group = await prepare(t);
  const { room, host, guest, puzzle } = group;
  puzzle.reply(recipe);
  await statusWhen(room, s => s.puzzle === 'model');
  const next = await firstBreak(group);
  await answer(host, host.last.investigation.options.find(o => o.label !== 'Lit AND unseen').label, false);
  next.reply({ ...interaction, id: 'quiet' });
  const quiet = await statusWhen(room, s => s.source === 'model' && s.scene === 'quiet');
  for (const p of group.phones) await p.wait('quiet preview', () => p.last.caseDirector.revision === quiet.revision);
  await runTimer(group);
  assert.equal((await room.status()).caseDirector.ready, 2);
  assert.equal(host.last.investigation.correct, false);
  assert.equal(guest.last.investigation.correct, undefined);
  for (const p of group.phones) assert.deepEqual(p.last.caseDirector.beats, []);
});

test('Unexpected model fields cannot supply an answer or an arbitrary action', async t => {
  const group = await prepare(t);
  const { room, host, guest } = group;
  group.puzzle.reply({ ...recipe, answer: 'a' });
  const prep = await statusWhen(room, s => !s.planning);
  assert.notEqual(prep.puzzle, 'model');
  const next = await firstBreak(group);
  assert.equal(host.last.investigation.title, 'The stitched crow');
  for (const c of guest.last.investigation.cards) assert.equal(c.moved, !c.lit && !c.watched);
  const preview = host.last.caseDirector;
  next.reply({ ...interaction, action: 'skipBreather' });
  const summary = await statusWhen(room, s => !s.planning);
  assert.notEqual(summary.interaction, 'model');
  assert.equal(summary.revision, preview.revision);
  assert.equal(host.last.haunt.phase, 'BREATHER_1');
  await runTimer(group);
  assert.deepEqual(host.last.caseDirector.beats, preview.beats);
  assert.deepEqual(host.last.caseDirector, guest.last.caseDirector);
});

test('A lower phone budget keeps an authored response without shadow or extra beats', async t => {
  const group = await prepare(t);
  const { room, host, guest } = group;
  group.puzzle.reply(recipe);
  await statusWhen(room, s => s.puzzle === 'model');
  const call = await firstBreak(group);
  await answer(host, 'Lit AND unseen', true);
  call.reply({ ...interaction, id: 'harvest', calm: 'footsteps' });
  await statusWhen(room, s => s.interaction === 'model');
  await runTimer(group, 1);
  const status = (await room.status()).caseDirector;
  assert.equal(status.budget, 1);
  assert.equal(status.interaction, 'authored');
  const beats = host.last.caseDirector.beats;
  assert.equal(beats.length, 2);
  assert.equal(beats[0].effect, 'whisper');
  assert.ok(beats.every(b => b.effect !== 'shadow'));
  assert.deepEqual(beats.slice(1), guest.last.caseDirector.beats.slice(1));
});

test('Identical opening sounds retain a valid scene but use the authored response', async t => {
  const group = await prepare(t);
  group.puzzle.reply(recipe);
  await statusWhen(group.room, s => s.puzzle === 'model');
  const call = await firstBreak(group);
  call.reply({ ...interaction, calm: 'footsteps', alarm: 'footsteps' });
  const result = await statusWhen(group.room, s => !s.planning);
  assert.equal(result.scene, 'hayloft');
  assert.equal(result.source, 'model');
  assert.equal(result.interaction, 'authored');
});

test('PREP rejoin keeps the same job and a completed response survives STOP with fresh confirmations', async t => {
  const group = await prepare(t);
  const { room, puzzle, host } = group;
  const before = (await room.status()).caseDirector.revision;
  const previous = group.guest;
  await previous.disconnect();
  await statusWhen(room, s => s.revision > before);
  group.phones[1] = group.guest = await room.join(previous.name, { previous });
  await statusWhen(room, s => s.revision >= before + 2);
  for (const p of group.phones) await aim(room, p, AWAY);
  assert.ok(!puzzle.res.destroyed);
  puzzle.reply(recipe);
  await statusWhen(room, s => s.puzzle === 'model');
  const next = await firstBreak(group);
  await answer(host, 'Lit AND unseen', true);
  const beats = await propose(group, next, 'hayloft');
  await ready(group);
  await host.phase('allStop', 'STOPPED');
  await host.phase('resume', 'BREATHER_1');
  const restored = (await room.status()).caseDirector;
  assert.equal(restored.interaction, 'model');
  assert.equal(restored.ready, 0);
  await runTimer(group);
  checkReaction(host, beats, 'whisper');
  assert.equal(group.calls.length, 2);
});

async function kid({ room, host, phones }, on) {
  const response = await fetch('http://127.0.0.1:' + room.port + '/api/unified/night', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Haunt-Host-Secret': host.secret },
    body: JSON.stringify({ action: 'kid', on }),
  });
  assert.equal(response.status, 200);
  for (const p of phones) await p.wait('Kid Mode', () => p.last.night.kid === on);
}

test('Kid Mode at launch prevents a verified puzzle replacing the authored case', async t => {
  const group = await prepare(t);
  const { host, phones, room } = group;
  group.puzzle.reply(recipe);
  await statusWhen(room, s => s.puzzle === 'model');
  await kid(group, true);
  await host.phase('start', 'R1');
  await tick(room, phones);
  await kid(group, false);
  for (const p of phones) await walk(p, 'mouth');
  await until(room, phones, () => host.last.haunt.phase === 'BREATHER_1', 'break', () => AWAY);
  assert.equal(host.last.investigation.title, 'The stitched crow');
  assert.equal((await room.status()).caseDirector.puzzle, 'authored');
});

test('Only one retry after interrupted generation, even on repeated Kid Mode changes', async t => {
  const group = await prepare(t);
  for (let i = 0; i < 2; i++) {
    const closed = once(group.calls[i].res, 'close', { signal: AbortSignal.timeout(5000) });
    await kid(group, true);
    await closed;
    assert.equal(group.host.last.caseDirector, undefined);
    await kid(group, false);
    if (i === 0 && group.calls.length < 2)
      await statusWhen(group.room, () => group.calls.length === 2);
  }
  const status = (await group.room.status()).caseDirector;
  assert.equal(status.planning, false);
  assert.equal(status.puzzle, 'authored');
  assert.equal(group.calls.length, 2);
});
