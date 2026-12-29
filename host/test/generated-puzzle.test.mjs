import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Investigation, caseProps, solveInvestigation } from '../dist/investigation.js';

const first = 'BREATHER_1', second = 'BREATHER_2';
const sample = { cause: 'both', light: 'lit', eye: 'seen', first: 1, second: 2, retry: 'light' };

test('only an allowlisted recipe can replace the authored case, once before any trial', () => {
  const file = new Investigation();
  for (const bad of [
    null, 42, [], 'model text', {}, { ...sample, cause: 'any' }, { ...sample, cause: undefined },
    { ...sample, first: -1 }, { ...sample, second: 4 },
    { ...sample, second: 2.5 }, { ...sample, first: '0' }, { ...sample, first: NaN },
    { ...sample, eye: 'watched' }, { ...sample, light: 'out' }, { ...sample, retry: 'both' },
    { ...sample, retry: undefined }, { ...sample, rule: 8 }, { ...sample, cards: [] },
    { ...sample, answer: 'a' }, { ...sample, title: '<b>move</b>' },
  ]) assert.equal(file.installRecipe(bad), false);
  const input = { ...sample };
  assert.equal(file.view('p', 'PREP'), undefined);
  assert.equal(file.installRecipe(input), true);
  input.light = 'dark';
  assert.equal(file.installRecipe(input), false);
  assert.equal(solveInvestigation(file.view('p', first).cards), 1);
  for (const phase of [first, second, 'R2', 'R3']) {
    const fallback = new Investigation();
    fallback.view('p', phase);
    fallback.forget('p');
    assert.equal(fallback.installRecipe(sample), false);
    assert.equal(solveInvestigation(fallback.view('late', first).cards), 8);
  }
});

test('a private trial survives retries and rejects stale seats, foreign answers and mutation', () => {
  const file = new Investigation();
  assert.equal(file.installRecipe(sample), true);
  const a = file.view('a', first), b = file.view('b', first);
  const correct = a.options.find(o => o.label === 'Lit AND watched').id;
  assert.notEqual(a.caseId, b.caseId);
  const copy = file.view('a', first);
  copy.options[0].label = 'modified';
  copy.cards[0].lit = !copy.cards[0].lit;
  assert.deepEqual(file.view('a', first), a);
  assert.equal(file.answer('b', first, a.caseId, correct), false);
  assert.equal(file.answer('a', first, a.caseId, 'other'), false);
  assert.equal(file.answer('a', second, a.caseId, correct), false);
  assert.equal(file.answer('a', first, a.caseId, correct), true);
  assert.equal(file.answer('a', 'R2', a.caseId, correct), true);
  assert.equal(file.answer('a', 'R2', a.caseId, a.options.find(o => o.id !== correct).id), false);
  assert.equal(file.answer('b', 'R2', b.caseId, correct), false);
  assert.deepEqual(file.view('b', first), b);
  file.forget('a');
  assert.equal(file.answer('a', first, a.caseId, correct), false);
  assert.equal(file.view('a', second).cards.length, 4);
  assert.equal(file.view('late', second).cards.length, 4);
});

function checkQuestion(q, count, rule, recall = false) {
  assert.deepEqual(Object.keys(q).sort(), ['cards', 'caseId', 'mode', 'options', 'prompt', 'step', 'title']);
  assert.equal(q.mode, 'question');
  assert.deepEqual(q.options.map(o => o.id).sort(), ['a', 'b', 'c'].slice(0, count));
  assert.equal(new Set(q.options.map(o => o.label)).size, count);
  for (const o of q.options) {
    assert.deepEqual(Object.keys(o).sort(), ['id', 'label']);
    assert.ok(o.label.length <= 21);
  }
  assert.ok(q.prompt.length <= 61);
  if (recall) assert.deepEqual(q.cards, []);
  else {
    assert.equal(q.cards.length, 4);
    assert.equal(solveInvestigation(q.cards), rule);
    for (const c of q.cards) assert.deepEqual(Object.keys(c).sort(), ['lit', 'moved', 'watched']);
  }
}

function finish(file, id, q, option, solution, rule, cause) {
  const phase = q.step === 1 ? first : second;
  const live = q.step === 1 ? 'R2' : 'R3';
  const expected = option && option.label === solution;
  if (option) {
    assert.equal(file.answer(id, phase, q.caseId, option.id), true);
    const result = file.view(id, phase);
    assert.equal(result.mode, 'result');
    assert.equal(result.choice, option.id);
    assert.equal(result.correct, expected);
    assert.equal(solveInvestigation(result.cards), rule);
    assert.ok(result.feedback.includes(cause));
    assert.ok(result.feedback.length <= 140);
  }
  const recap = file.view(id, live);
  assert.equal(recap.mode, 'recap');
  assert.equal(recap.caseId, q.caseId);
  assert.equal(recap.correct, expected);
  assert.equal(recap.choice, option?.id);
  assert.equal(recap.feedback.includes('stays still'), expected !== false);
  assert.ok(recap.feedback.includes(q.title.slice(4)));
  assert.ok(recap.feedback.length <= 60);
  return expected === true;
}

test('single causes need both moving cards and keep exactly one prevention action', () => {
  let accepted = 0;
  for (const variant of ['doll', 'alternate']) for (const cause of ['light', 'eye'])
    for (const light of ['lit', 'dark']) for (const eye of ['seen', 'unseen'])
      for (const retry of ['light', 'eye']) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
        const file = new Investigation(variant);
        const installed = file.installRecipe({ light, eye, cause, retry, first: a, second: b });
        if (variant === 'alternate' && (eye === 'seen' || cause === 'light')) {
          assert.equal(installed, false);
          continue;
        }
        assert.ok(installed);
        accepted++;
        const lit = light === 'lit', watched = eye === 'seen', flame = cause === 'light';
        const key = flame ? (lit ? 'Candle lit alone' : 'Candle out alone') : (watched ? 'Watched alone' : 'Unseen alone');
        const reason = flame ? 'the candle is ' + (lit ? 'lit' : 'out') : (watched ? 'a' : 'no') + ' camera watches';
        const rule = flame ? (lit ? 5 : 10) : (watched ? 3 : 12);
        const block = flame ? (lit ? 'Snuff the candle' : 'Light the candle') : (watched ? 'Turn cameras away' : 'Aim a camera at it');
        for (let i = 0; i <= 3; i++) for (let j = 0; j <= 2; j++) {
          const id = i + '-' + j;
          const q = file.view(id, first);
          checkQuestion(q, 3, rule);
          assert.equal(q.cards.filter(c => c.moved).length, 2);
          const sorted = q.options.slice().sort((x, y) => x.label.localeCompare(y.label));
          assert.ok(sorted.some(o => o.label === key));
          const solved = finish(file, id, q, sorted[i], key, rule, reason);
          const p = file.view(id, second);
          checkQuestion(p, 2, rule, solved);
          const choices = p.options.slice().sort((x, y) => x.label.localeCompare(y.label));
          assert.ok(choices.some(o => o.label === block));
          const right = finish(file, id, p, choices[j], block, rule, reason);
          if (variant === 'alternate' && right) assert.equal(choices[j].label, 'Aim a camera at it');
        }
      }
  assert.equal(accepted, 320);
});

// Independently solve from the visible labels, including BOTH wrong deductions,
// a skipped deduction, a skipped prediction and the alternate recall branch.
for (const [variant, count] of [['doll', 128], ['alternate', 64]]) {
  test(variant + ' supports ' + count + ' generated cases with exactly one answer per step', () => {
    const titles = [new Set(), new Set()];
    const names = caseProps(variant === 'doll' ? 'werewolf' : 'scarecrow');
    let accepted = 0, lookingAway = 0;
    for (const light of ['lit', 'dark']) for (const eye of ['seen', 'unseen']) {
      const lit = light === 'lit', watched = eye === 'seen';
      const rule = lit ? (watched ? 1 : 4) : (watched ? 2 : 8);
      const cause = 'the candle is ' + (lit ? 'lit' : 'out') + ' and ' + (watched ? 'a' : 'no') + ' camera watches';
      const key = (lit ? 'Lit' : 'Out') + ' AND ' + (watched ? 'watched' : 'unseen');
      for (const retry of ['light', 'eye']) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
        const file = new Investigation(variant);
        const installed = file.installRecipe({ cause: 'both', light, eye, first: a, second: b, retry });
        if (variant === 'alternate' && watched) {
          assert.equal(installed, false);
          assert.equal(solveInvestigation(file.view('fallback', first).cards), 8);
          continue;
        }
        assert.equal(installed, true);
        accepted++;
        for (let i = 0; i <= 3; i++) for (let j = 0; j <= 2; j++) {
          const id = i + '-' + j;
          const q = file.view(id, first);
          checkQuestion(q, 3, rule);
          assert.equal(q.title, 'The ' + names.first[a]);
          titles[0].add(q.title);
          const ordered = q.options.slice().sort((x, y) => x.label.localeCompare(y.label));
          assert.equal(ordered.filter(o => o.label === key).length, 1);
          const single = ordered.filter(o => o.label !== key).map(o => o.label);
          assert.ok(single.includes(lit ? 'Candle lit alone' : 'Candle out alone'));
          assert.ok(single.includes(watched ? 'Watched alone' : 'Unseen alone'));
          assert.ok(q.cards.some(c => !c.moved && c.lit === lit));
          assert.ok(q.cards.some(c => !c.moved && c.watched === watched));
          const solved = finish(file, id, q, ordered[i], key, rule, cause);
          const p = file.view(id, second);
          checkQuestion(p, 2, rule, solved);
          assert.equal(p.title, 'The ' + names.second[b]);
          titles[1].add(p.title);
          assert.notEqual(p.title, q.title);
          const lightChoice = solved ? retry !== 'light' : retry === 'light';
          const fixed = lightChoice ? (watched ? 'A camera watches.' : 'No camera watches.')
            : (lit ? 'The candle is lit.' : 'The candle is out.');
          assert.ok(p.prompt.includes(fixed));
          const labels = lightChoice ? ['Light the candle', 'Snuff the candle'] : ['Aim a camera at it', 'Turn cameras away'];
          const choices = p.options.slice().sort((x, y) => x.label.localeCompare(y.label));
          assert.deepEqual(choices.map(o => o.label), labels);
          const prevent = labels[Number(lightChoice ? lit : watched)];
          const correct = finish(file, id, p, choices[j], prevent, rule, cause);
          if (variant === 'alternate' && choices[j]?.label === 'Turn cameras away') {
            assert.equal(correct, false);
            lookingAway++;
          }
        }
      }
    }
    assert.equal(accepted, count);
    // Half of the recipes vary the camera on recall (one correct deduction).
    // The other half vary it after either wrong deduction or a skipped answer.
    if (variant === 'alternate') assert.equal(lookingAway, 32 * (1 + 3));
    assert.equal(titles[0].size, 4);
    assert.equal(titles[1].size, 4);
    assert.equal(new Set([...titles[0], ...titles[1]]).size, 8);
  });
}
