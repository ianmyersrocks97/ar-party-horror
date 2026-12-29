import { AVAILABLE_HAUNTS } from '../dist/unified-haunt.js';
import { caseConstraints, caseProps, investigationFor } from '../dist/investigation.js';
import { proposePuzzle } from '../dist/director-plans.js';
import { themes, privateVoices } from '../dist/haunt-themes.js';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { directorInventory, optionsFor, propose, proposeInteraction, selectPlan, responseBeats } from '../dist/director-plans.js';
import { echoes, offerEchoes, permitted, scheduleEchoes } from '../dist/echoes.js';

test('all 204 scene arrangements preserve later beats and spacing at maximum reaction delay', () => {
  for (const haunt of AVAILABLE_HAUNTS) {
    const plans = optionsFor({ haunt, round: 'R2', tv: true, previous: [], pressure: 0 });
    assert.equal(plans.filter(p => p.budget).length, 6);
    for (const plan of plans) {
      const before = structuredClone(plan.beats);
      const pair = { id: plan.id, calm: 'whisper', alarm: 'knock', delay: 4 };
      for (const correct of [true, false]) {
        const beats = responseBeats(plan, correct, pair);
        assert.equal(beats.length, before.length);
        if (!beats.length) continue;
        assert.equal(beats[0].effect, correct ? pair.calm : pair.alarm);
        assert.equal(beats[0].atMs, before[0].atMs + 800);
        assert.deepEqual(beats.slice(1), before.slice(1));
        assert.ok(beats[1].atMs - beats[0].atMs >= 3000);
        assert.deepEqual(plan.beats, before);
      }
    }
  }
});

const calm = { haunt: 'werewolf', round: 'R1', previous: [], pressure: 0, tv: true };
const quiet = { id: 'quiet', beats: [], budget: 0, swarmLimit: 0 };

test('all 400 echoes remain separate from scene IDs', () => {
  assert.equal(directorInventory.size, 400);
  assert.equal([...directorInventory.keys()].filter(k => k.startsWith('A')).length, 349);
  for (const id of directorInventory.keys()) assert.notEqual(selectPlan(calm, id, 3).id, id);
});

test('every authored scene fits its tier and each context offers a safe fallback', () => {
  const scenes = new Set();
  for (const haunt of AVAILABLE_HAUNTS) {
    for (const round of ['R1', 'R2', 'R3']) {
      for (const pressure of [0, 1, 2]) {
        for (const tv of [false, true]) {
          const ctx = { ...calm, haunt, round, pressure, tv };
          const options = optionsFor(ctx);
          assert.deepEqual(options.at(-1), quiet);
          assert.equal(new Set(options.map(p => p.id)).size, options.length);
          for (const plan of options.slice(0, -1)) {
            scenes.add(plan.id);
            assert.ok(plan.budget >= 1 && plan.budget <= 3 - pressure);
            assert.equal(plan.swarmLimit, tv ? [0, 50, 100, 200][plan.budget] : 0);
            assert.equal(plan.beats.length, plan.budget + 1);
            assert.equal(plan.beats.filter(b => b.effect === 'shadow').length, Number(plan.budget > 1));
            let last = 0;
            for (const beat of plan.beats) {
              assert.ok(['knock', 'footsteps', 'whisper', 'shadow'].includes(beat.effect));
              assert.ok(Number.isInteger(beat.atMs) && beat.atMs >= 5000 && beat.atMs <= 25000);
              assert.ok(beat.atMs - last >= 3000);
              last = beat.atMs;
            }
            assert.deepEqual(selectPlan(ctx, plan.id, 3), plan);
          }
          for (const max of [0, 1, 2, 3]) {
            const expected = options.find(p => p.budget <= max);
            assert.equal(expected.budget, Math.min(max, 3 - pressure));
            assert.deepEqual(selectPlan(ctx, undefined, max), expected);
            assert.deepEqual(selectPlan(ctx, 'unapproved', max), expected);
            assert.deepEqual(selectPlan(ctx, options[0].id, max), expected);
          }
        }
      }
    }
  }
  assert.equal(scenes.size, 204);
});

test('live eligibility wins over stale choices and scene copies cannot change the catalog', () => {
  const [first, alternative] = optionsFor(calm);
  const next = { ...calm, round: 'R2', previous: [first.id] };
  assert.deepEqual(selectPlan(next, first.id, 3), alternative);
  assert.deepEqual(selectPlan({ ...calm, round: 'R2' }, undefined, 3), alternative);
  assert.equal(selectPlan({ ...calm, tv: false }, first.id, 3).swarmLimit, 0);
  assert.equal(selectPlan({ ...calm, pressure: 2 }, first.id, 3).budget, 1);
  assert.deepEqual(selectPlan({ ...calm, haunt: 'not-a-haunt' }, first.id, 3), quiet);
  for (const unsafe of [undefined, null, false, -1, '3', 2.5, 4, NaN, Infinity]) {
    assert.deepEqual(selectPlan(calm, first.id, unsafe), quiet);
  }
  first.beats[0].effect = 'damage';
  first.swarmLimit = 999;
  assert.notDeepEqual(selectPlan(calm, first.id, 3), first);
});

async function ollama(t, reply) {
  const env = { HAUNT_DIRECTOR_MODEL: process.env.HAUNT_DIRECTOR_MODEL, HAUNT_DIRECTOR_PORT: process.env.HAUNT_DIRECTOR_PORT };
  const requests = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    requests.push({ method: req.method, url: req.url, body: raw && JSON.parse(raw) });
    reply(res, requests.length);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    for (const [key, value] of Object.entries(env)) {
      if (value == null) delete process.env[key];
      else process.env[key] = value;
    }
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  });
  process.env.HAUNT_DIRECTOR_MODEL = 'qwen3:1.7b';
  process.env.HAUNT_DIRECTOR_PORT = String(server.address().port);
  return requests;
}

const answer = content => JSON.stringify({ done: true, message: { role: 'assistant', content } });
const ask = (ctx = calm) => propose(ctx, new AbortController().signal);

test('the model receives only each haunt’s eligible rules, props, setting and slate', async t => {
  const requests = await ollama(t, res => {
    const payload = JSON.parse(requests.at(-1).body.messages[1].content);
    const result = payload.round
      ? { id: payload.plans[0].id, echo: payload.echoes[0][0], calm: 'whisper', alarm: 'knock', delay: 0 }
      : { cause: 'both', light: 'dark', eye: 'unseen', first: 2, second: 3, retry: 'eye' };
    res.end(answer(JSON.stringify(result)));
  });
  for (const haunt of AVAILABLE_HAUNTS) {
    const recipe = await proposePuzzle(haunt, AbortSignal.timeout(5000));
    assert.ok(investigationFor(haunt).installRecipe(recipe), haunt);
    const puzzle = requests.at(-1).body;
    const props = JSON.parse(puzzle.messages[1].content);
    assert.equal(props.haunt, haunt);
    assert.deepEqual([props.first, props.second], Object.values(caseProps(haunt)));
    for (const [key, allowed] of Object.entries(caseConstraints(haunt)))
      assert.deepEqual(puzzle.format.properties[key].enum, allowed);
    const ctx = { ...calm, round: 'R2', haunt };
    const slate = offerEchoes(new Set(), undefined, haunt);
    const result = await proposeInteraction(ctx, AbortSignal.timeout(5000), slate);
    assert.equal(result.echo, slate[0]);
    const scene = JSON.parse(requests.at(-1).body.messages[1].content);
    assert.equal(scene.setting, themes[haunt].name);
    assert.equal(scene.motif, echoes.get(themes[haunt].room).asset);
    assert.deepEqual(scene.echoes.map(([id]) => id), slate);
    if (privateVoices(haunt)) assert.ok(scene.plans.every(plan =>
      plan.beats.every(b => b.effect === 'footsteps' || b.effect === 'shadow')));
  }
  assert.equal(requests.length, 68);
});

test('every interaction can lead a full-budget performance and respects all scene windows', () => {
  for (const [id, entry] of echoes) {
    const offer = offerEchoes(new Set(), id);
    assert.equal(offer[0], id);
    assert.equal(new Set(offer).size, offer.length);
    assert.equal(entry.profile, null);
    assert.equal(entry.enabled, true);
    for (const haunt of AVAILABLE_HAUNTS) {
      for (const plan of optionsFor({ ...calm, haunt, tv: true, previous: [], pressure: 0 })) {
        const cues = scheduleEchoes(plan, offer, id);
        if (plan.budget >= entry.budget) assert.equal(cues[0].id, id);
        assert.ok(cues.length <= plan.budget);
        assert.ok(cues.filter(c => c.id[0] === 'R').length <= 1);
        for (const [i, cue] of cues.entries()) {
          assert.ok(cue.budget <= plan.budget);
          assert.ok(cue.atMs >= 13000 && cue.atMs < 65000);
          if (i) assert.ok(cue.atMs >= cues[i-1].atMs + 14000);
          assert.ok(plan.beats.every(b => Math.abs(b.atMs - cue.atMs) >= 4000));
        }
      }
    }
  }
});

test('rotation ignores used IDs and Scarecrow excludes attacks even with a forced ID', () => {
  const used = new Set(['R040', 'R103', 'A226']);
  assert.equal(permitted('A076', true), false);
  for (const id of offerEchoes(used, 'A076', true)) {
    assert.ok(permitted(id, true));
    assert.ok(!used.has(id));
  }
  assert.equal(permitted('A076', false), true);
  assert.ok(offerEchoes(new Set(echoes.keys())).length > 0);
});

test('one bounded local request can select an echo but cannot inject an unoffered ID', async t => {
  const offer = ['A226', 'R103', 'R040'];
  const pair = { id: optionsFor(calm)[0].id, calm: 'whisper', alarm: 'knock', delay: 3 };
  const requests = await ollama(t, (res, n) => res.end(answer(JSON.stringify({
    ...pair, echo: n === 1 ? 'R040' : 'A001',
  }))));
  const ask = () => proposeInteraction(calm, new AbortController().signal, offer);
  assert.deepEqual(await ask(), { ...pair, echo: 'R040' });
  assert.deepEqual(requests[0].body.format.properties.echo.enum, offer);
  assert.equal(requests.length, 1);
  assert.deepEqual(await ask(), pair);
});

test('loopback Ollama can select a different approved scene but never sees seat data', async t => {
  const ctx = { ...calm, previous: ['secret'], roomId: 'secret', answers: ['secret'], names: ['secret'] };
  const plans = optionsFor(calm);
  const id = plans[1].id;
  const requests = await ollama(t, res => res.end(answer(JSON.stringify({ id }))));
  assert.equal(await ask(ctx), id);
  const [{ method, url, body }] = requests;
  assert.equal(method, 'POST');
  assert.equal(url, '/api/chat');
  assert.equal(body.model, 'qwen3:1.7b');
  assert.equal(body.stream, false);
  assert.equal(body.think, false);
  assert.ok(body.options.num_predict <= 64);
  assert.equal(body.format.additionalProperties, false);
  assert.deepEqual(body.format.properties.id.enum, plans.map(p => p.id));
  assert.deepEqual(JSON.parse(body.messages[1].content).plans, plans);
  assert.ok(!JSON.stringify(body).includes('secret'));
});

test('no request on missing model, invalid port, unsupported context or prior cancellation', async t => {
  const requests = await ollama(t, res => res.end('unexpected'));
  assert.equal(await propose(calm, AbortSignal.abort()), undefined);
  assert.equal(await ask({ ...calm, haunt: 'other' }), undefined);
  for (const value of ['', ' ', 'https://elsewhere', 'model:cloud']) {
    process.env.HAUNT_DIRECTOR_MODEL = value;
    assert.equal(await ask(), undefined);
  }
  process.env.HAUNT_DIRECTOR_MODEL = 'qwen3:1.7b';
  for (const value of ['0', '-1', '99999', '80/path', '80@elsewhere']) {
    process.env.HAUNT_DIRECTOR_PORT = value;
    assert.equal(await ask(), undefined);
  }
  assert.equal(requests.length, 0);
});

test('redirects, errors, malformed, unapproved and overlong replies use the authored path', async t => {
  const id = optionsFor(calm)[0].id;
  const valid = answer(JSON.stringify({ id }));
  const replies = [
    res => res.writeHead(307, { location: '/wrong' }).end(),
    res => res.writeHead(500).end(valid),
    res => res.end('not JSON'),
    res => res.end(valid.replace('"done":true', '"done":false')),
    res => res.end(answer('{"id":"unknown"}')),
    res => res.end(answer(JSON.stringify({ id, url: 'file:///extra' }))),
    res => res.end(answer('please play ' + id)),
    res => { res.write(' '.repeat(4096)); res.end(' '.repeat(4096) + valid); },
  ];
  const requests = await ollama(t, (res, n) => {
    if (n <= replies.length) replies[n - 1](res);
    else res.end();
  });
  for (let i = 0; i < replies.length; i++) {
    assert.equal(await ask(), undefined);
    assert.equal(requests.length, i + 1);
  }
});

for (const source of ['host cancellation', 'local deadline']) {
  test(source + ' interrupts an in-flight model stream', { timeout: 3000 }, async t => {
    const stop = new AbortController();
    const deadline = new AbortController();
    let timeout;
    await ollama(t, res => {
      res.write('{"done":');
      setTimeout(() => (source === 'local deadline' ? deadline : stop).abort(), 30);
    });
    t.mock.method(AbortSignal, 'timeout', ms => { timeout = ms; return deadline.signal; });
    assert.equal(await propose(calm, stop.signal), undefined);
    assert.ok(timeout > 0 && timeout <= 20000);
  });
}
