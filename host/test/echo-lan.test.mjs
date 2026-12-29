import assert from 'node:assert/strict';
import { once } from 'node:events';
import test from 'node:test';
import { openRoom } from './support/wave13-room.mjs';
import { stepClock, walk } from './support/wave14-room.mjs';
import { AWAY, aim, until } from './support/wave15d-room.mjs';

// Real phone sockets, controlled game clock, no real model or GPU required.
async function prepare(t, enabled = true) {
  const env = {
    HAUNT_DIRECTOR: '1', HAUNT_ECHOES: enabled ? '1' : '0', HAUNT_ECHO_ID: 'A226',
    HAUNT_DIRECTOR_MODEL: '', HAUNT_GENERATE: '0',
  };
  const previous = Object.keys(env).map(k => [k, process.env[k]]);
  t.after(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  Object.assign(process.env, env);
  const room = await openRoom(t, 'scarecrow', { investigation: true });
  const host = await room.join('Lead'), guest = await room.join('Guest');
  const phones = [host, guest];
  for (const p of phones) assert.equal(p.last.caseEcho, undefined);
  await host.phase('begin', 'PREP');
  await guest.wait('guest PREP', () => guest.last.haunt.phase === 'PREP');
  for (const p of phones) await aim(room, p, AWAY);
  const { caseDirector: preview, caseEcho: echo } = host.last;
  assert.equal(preview.state, 'prepare');
  assert.deepEqual(guest.last.caseEcho, echo);
  assert.deepEqual(guest.last.caseDirector, preview);
  if (enabled) checkCue(host.last);
  else assert.equal(echo, undefined);
  return { room, host, guest, phones, preview, echo };
}

function checkCue({ caseDirector: scene, caseEcho: echo }) {
  // Keep the legacy five-key director and public cues free of seat data,
  // model offers, answers, asset paths and device capability reports.
  assert.deepEqual(Object.keys(scene).sort(), ['beats', 'elapsedMs', 'revision', 'round', 'state']);
  assert.deepEqual(Object.keys(echo).sort(), ['cues', 'revision', 'round']);
  assert.equal(echo.revision, scene.revision);
  assert.equal(echo.round, scene.round);
  assert.equal(echo.cues[0].id, 'A226');
  assert.equal(echo.cues[0].budget, 2);
  assert.ok(echo.cues.length <= 3);
  assert.equal(new Set(echo.cues.map(c => c.id)).size, echo.cues.length);
  for (const [i, cue] of echo.cues.entries()) {
    assert.deepEqual(Object.keys(cue).sort(), ['atMs', 'budget', 'id']);
    assert.match(cue.id, /^[AR]\d{3}$/);
    assert.ok(Number.isInteger(cue.atMs) && cue.atMs >= 13000);
    assert.ok([1, 2].includes(cue.budget));
    assert.ok(scene.beats.every(b => Math.abs(b.atMs - cue.atMs) >= 4000));
    if (i) assert.ok(cue.atMs - echo.cues[i - 1].atMs >= 14000);
  }
}

async function ready(phone, fields = {}) {
  const receipt = once(phone.room.server.io.sockets.sockets.get(phone.sid), 'directorReady',
    { signal: AbortSignal.timeout(5000) });
  phone.ws.send('42' + JSON.stringify(['directorReady', {
    revision: phone.last.caseDirector.revision,
    stopGeneration: phone.last.stop.generation,
    budget: 3, echo: true, ...fields,
  }]));
  await receipt;
}

async function start({ host, guest }) {
  await host.phase('start', 'R1');
  await guest.wait('guest R1', () => guest.last.haunt.phase === 'R1');
  assert.equal(host.last.caseDirector.state, 'live');
  assert.deepEqual(guest.last.caseDirector, host.last.caseDirector);
  assert.deepEqual(guest.last.caseEcho, host.last.caseEcho);
}

test('echoes commit on fresh capability reports and share the STOP-safe director clock', async t => {
  const group = await prepare(t);
  const { host, guest, room, phones, echo, preview } = group;
  for (const p of phones) await ready(p);
  await start(group);
  checkCue(host.last);
  assert.deepEqual(host.last.caseEcho, echo);
  assert.deepEqual(host.last.caseDirector.beats, preview.beats);
  await stepClock(room, phones, 327);
  const before = guest.last.caseDirector;
  assert.equal(before.elapsedMs, 327);
  await host.phase('allStop', 'STOPPED');
  await guest.wait('STOP', () => guest.last.stop.stopped);
  for (const p of phones) {
    assert.equal(p.last.caseEcho, undefined);
    assert.equal(p.last.caseDirector, undefined);
  }
  room.now += 3000;
  await host.phase('resume', 'R1');
  await guest.wait('resume', () => !guest.last.stop.stopped && guest.last.stop.generation === host.last.stop.generation);
  for (const p of phones) {
    assert.deepEqual(p.last.caseDirector, before);
    assert.deepEqual(p.last.caseEcho, echo);
  }
  await stepClock(room, phones, 1);
  assert.equal(guest.last.caseDirector.elapsedMs, 328);
});

for (const [label, fields, quiet] of [
  ['v42 client without capability', { echo: undefined }, false],
  ['zero budget', { budget: 0 }, true],
  ['invalid capability', { echo: 'true' }, true],
  ['wrong revision', { revision: 0 }, true],
  ['stale STOP generation', { stopGeneration: 1_000_000 }, true],
]) {
  test('no live echoes with ' + label, async t => {
    const group = await prepare(t);
    const { host, guest, preview } = group;
    await ready(host);
    await ready(guest, fields);
    await start(group);
    assert.equal(host.last.caseEcho, undefined);
    assert.deepEqual(host.last.caseDirector.beats, quiet ? [] : preview.beats);
    await ready(guest);
    await stepClock(group.room, group.phones, 250);
    assert.equal(host.last.caseEcho, undefined, 'late confirmation must not resurrect a cue');
  });
}

test('an expired echo report cannot authorize a later round start', async t => {
  const group = await prepare(t);
  await ready(group.guest);
  group.room.now += 8001;
  await ready(group.host);
  for (const p of group.phones) await aim(group.room, p, AWAY);
  await start(group);
  assert.equal(group.host.last.caseEcho, undefined);
  assert.deepEqual(group.host.last.caseDirector.beats, []);
});

test('echo kill switch preserves the v42 director even with a forced ID and capable phones', async t => {
  const group = await prepare(t, false);
  for (const p of group.phones) await ready(p);
  await start(group);
  for (const p of group.phones) {
    assert.deepEqual(p.last.caseDirector.beats, group.preview.beats);
    assert.ok(p.frames.every(f => !('caseEcho' in f)));
  }
});

test('echo preview is shared, investigation answers stay private, R1 reports cannot authorize R2', async t => {
  const group = await prepare(t);
  const { room, phones, host, guest, echo } = group;
  for (const p of phones) await ready(p);
  await start(group);
  await stepClock(room, phones, 500);
  for (const p of phones) await walk(p, 'mouth');
  await until(room, phones, () => phones.every(p => p.last.haunt.phase === 'BREATHER_1'), 'break', () => AWAY);
  checkCue(host.last);
  const pending = host.last.caseEcho;
  assert.equal(pending.round, 'R2');
  assert.notEqual(pending.revision, echo.revision);
  const { caseId } = guest.last.investigation;
  const result = await guest.command('caseAnswer', { caseId, choice: 'b' }, f => f.investigation?.mode === 'result');
  assert.deepEqual(result.caseEcho, pending);
  assert.ok(!JSON.stringify([host.frames, await room.status()]).includes(caseId));
  await ready(host);
  await ready(guest, { revision: echo.revision });
  await host.phase('skipBreather', 'R2');
  await guest.wait('guest R2', () => guest.last.haunt.phase === 'R2');
  for (const p of phones) {
    assert.equal(p.last.caseEcho, undefined);
    assert.deepEqual(p.last.caseDirector.beats, []);
  }
});
