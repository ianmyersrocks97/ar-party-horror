import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Investigation, solveInvestigation } from '../dist/investigation.js';

const first = 'BREATHER_1';
const second = 'BREATHER_2';

test('only complete consistent evidence uniquely determines the doll rule', () => {
  const game = new Investigation();
  const { cards } = game.view('a', first);
  assert.equal(cards.length, 4);
  for (const card of cards) assert.equal(card.moved, !card.lit && !card.watched);
  for (let mask = 0; mask < 16; mask++) {
    const visible = cards.filter((_, i) => mask & (1 << i));
    assert.equal(solveInvestigation(visible), mask === 15 ? 8 : undefined);
  }
  assert.equal(solveInvestigation([...cards, { ...cards[0], moved: !cards[0].moved }]), undefined);
  assert.equal(solveInvestigation([...cards.slice(0, 3), cards[0]]), undefined);
  cards[0].moved = !cards[0].moved;
  assert.equal(solveInvestigation(game.view('a', first).cards), 8);
});

test('Scarecrow preserves shuffled seat evidence and accepts only exact repeats in the next round', () => {
  const game = new Investigation('alternate');
  for (const [phase, round, prop, answer] of [[first, 'R2', 'crow', 'b'], [second, 'R3', 'bride', 'a']]) {
    const q = game.view('seat', phase);
    assert.ok(q.title.includes(prop) && q.prompt.includes(prop));
    assert.deepEqual(q.options.map(o => o.id).sort(), phase === first ? ['a','b','c'] : ['a','b']);
    assert.deepEqual(game.view('seat', phase), q);
    const copy = game.view('seat', phase);
    copy.options[0].label = 'tamper';
    copy.cards.reverse();
    assert.deepEqual(game.view('seat', phase), q);
    assert.equal(game.answer('seat', phase, q.caseId, answer), true);
    const result = game.view('seat', phase);
    assert.equal(result.correct, true);
    assert.equal(solveInvestigation(result.cards), 8);
    if (phase === first) assert.deepEqual(result.cards, q.cards);
    const recap = game.view('seat', round);
    assert.ok(recap.feedback.includes(prop));
    assert.equal(game.answer('seat', round, q.caseId, answer), true);
    assert.equal(game.answer('seat', round, q.caseId, answer === 'a' ? 'b' : 'a'), false);
    assert.equal(game.answer('seat', round, 'stale', answer), false);
    assert.equal(game.answer('seat', round === 'R2' ? 'R3' : 'R2', q.caseId, answer), false);
    assert.deepEqual(game.view('seat', round), recap);
  }
});

test('issued IDs and answers belong to one seat, break and haunt only', () => {
  const game = new Investigation();
  const alice = game.view('alice', first);
  const bob = game.view('bob', first);
  assert.notEqual(alice.caseId, bob.caseId);
  assert.deepEqual(game.view('alice', first), alice);
  assert.equal(game.answer('bob', first, alice.caseId, 'b'), false);
  assert.equal(game.answer('alice', second, alice.caseId, 'b'), false);
  assert.equal(game.answer('alice', first, alice.caseId, 'invalid'), false);
  assert.deepEqual(game.view('alice', first), alice);
  assert.equal(game.answer('alice', first, alice.caseId, 'b'), true);
  const result = game.view('alice', first);
  assert.equal(result.mode, 'result');
  assert.equal(result.correct, true);
  assert.equal(game.answer('alice', first, alice.caseId, 'b'), true);
  assert.equal(game.answer('alice', first, alice.caseId, 'a'), false);
  assert.deepEqual(game.view('alice', first), result);
  assert.deepEqual(game.view('bob', first), bob);
  assert.notEqual(game.view('alice', second).caseId, alice.caseId);
  const fresh = new Investigation();
  assert.notEqual(fresh.view('alice', first).caseId, alice.caseId);
  assert.equal(fresh.answer('alice', first, alice.caseId, 'b'), false);
  game.forget('alice');
  assert.equal(game.answer('alice', first, alice.caseId, 'b'), false);
  assert.equal(game.view('alice', first).mode, 'question');
  assert.deepEqual(game.view('bob', first), bob);
});

test('recaps follow the trial outcome and a skipped break gives safe ungraded protection', () => {
  const game = new Investigation();
  for (const [phase, round] of [[first, 'R2'], [second, 'R3']]) {
    const q = game.view('seat', phase);
    const recap = game.view('seat', round);
    assert.equal(recap.mode, 'recap');
    assert.equal(recap.caseId, q.caseId);
    assert.equal(recap.correct, undefined);
    assert.equal(recap.choice, undefined);
    assert.match(recap.feedback, /spare candle/);
    assert.equal(game.answer('seat', round, q.caseId, 'a'), false);
    assert.deepEqual(game.view('seat', round), recap);
  }
  for (const phase of ['LOBBY', 'PREP', 'R1', 'STOPPED', 'FAILED', 'COMPLETE', 'BREATHER_3']) {
    assert.equal(game.view('seat', phase), undefined);
    assert.equal(game.answer('seat', phase, 'x', 'a'), false);
  }
});

test('the second trial adapts to the first deduction and each prediction has one valid action', () => {
  for (const deduction of [null, 'a', 'b', 'c']) {
    for (const prediction of ['a', 'b']) {
      const game = new Investigation();
      const q = game.view('seat', first);
      if (deduction) {
        assert.equal(game.answer('seat', first, q.caseId, deduction), true);
        assert.equal(game.view('seat', 'R2').correct, deduction === 'b');
      }
      const follow = game.view('seat', second);
      assert.equal(follow.step, 2);
      assert.match(follow.prompt, deduction === 'b' ? /flame dies/ : /No camera/);
      assert.equal(follow.options.length, 2);
      for (const question of [q, follow]) {
        assert.deepEqual(Object.keys(question).sort(),
          ['cards', 'caseId', 'mode', 'options', 'prompt', 'step', 'title']);
        for (const o of question.options) assert.deepEqual(Object.keys(o).sort(), ['id', 'label']);
        if (question.step === 2 && deduction === 'b') assert.deepEqual(question.cards, []);
        else assert.equal(solveInvestigation(question.cards), 8);
      }
      assert.equal(game.answer('seat', second, q.caseId, prediction), false);
      assert.equal(game.answer('seat', second, follow.caseId, prediction), true);
      const result = game.view('seat', second);
      assert.equal(solveInvestigation(result.cards), 8);
      assert.equal(result.choice, prediction);
      assert.equal(result.correct, prediction === 'a');
      const recap = game.view('seat', 'R3');
      assert.equal(recap.correct, result.correct);
      assert.match(recap.feedback, prediction === 'a' ? /stays/ : /hoofprints/);
    }
  }
});
