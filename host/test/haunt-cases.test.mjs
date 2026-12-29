import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AVAILABLE_HAUNTS } from '../dist/unified-haunt.js';
import { caseConstraints, caseProps, investigationFor, solveInvestigation } from '../dist/investigation.js';

test('every haunt has its own two prop sets and offline reconstruction', () => {
  const sets = new Set();
  const stories = new Set();
  for (const haunt of AVAILABLE_HAUNTS) {
    const names = caseProps(haunt);
    assert.equal(names.first.length, 4);
    assert.equal(names.second.length, 4);
    assert.equal(new Set([...names.first, ...names.second]).size, 8, haunt);
    sets.add(JSON.stringify(names));

    const file = investigationFor(haunt);
    const first = file.view('reader', 'BREATHER_1');
    assert.equal(solveInvestigation(first.cards), 8);
    assert.ok(file.answer('reader', 'BREATHER_1', first.caseId, 'b'));
    assert.equal(file.view('reader', 'R2').correct, true);
    const second = file.view('reader', 'BREATHER_2');
    assert.deepEqual(second.cards, []);
    assert.ok(file.answer('reader', 'BREATHER_2', second.caseId, 'b'));
    const recap = file.view('reader', 'R3');
    assert.equal(recap.correct, false);
    assert.ok(first.title.includes(names.first[0]));
    assert.ok(second.title.includes(names.second[0]));
    assert.ok(recap.feedback.includes(names.second[0]));
    assert.equal(file.view('late', 'BREATHER_2').cards.length, 4);
    stories.add(first.title + '/' + second.title);
  }
  assert.equal(sets.size, 34);
  assert.equal(stories.size, 34);
});

test('each recipe agrees with scene restrictions, solves both steps and fits the phone', () => {
  let accepted = 0, rejected = 0;
  for (const haunt of AVAILABLE_HAUNTS) {
    const limits = caseConstraints(haunt);
    const keepLight = ['camazotz', 'darkness', 'deep-one', 'hanged', 'kraken', 'llorona', 'pharaoh', 'star-spawn'].includes(haunt);
    const keepGaze = ['darkness', 'golem', 'mech', 'scarecrow'].includes(haunt);
    const names = caseProps(haunt);
    for (const cause of ['both', 'eye', 'light']) for (const light of ['lit', 'dark'])
      for (const eye of ['seen', 'unseen']) for (const retry of ['light', 'eye'])
        for (let first = 0; first < 4; first++) for (let second = 0; second < 4; second++) {
          const file = investigationFor(haunt);
          const lit = light === 'lit', watched = eye === 'seen';
          const valid = !(keepLight && lit || keepGaze && watched || haunt === 'scarecrow' && cause === 'light');
          const offered = limits.cause.includes(cause) && limits.eye.includes(eye) && limits.light.includes(light);
          assert.equal(offered, valid, haunt);
          assert.equal(file.installRecipe({ cause, light, eye, first, second, retry }), valid, haunt);
          if (!valid) {
            rejected++;
            continue;
          }
          accepted++;
          const key = cause === 'both' ? (lit ? 'Lit' : 'Out') + ' AND ' + (watched ? 'watched' : 'unseen')
            : cause === 'light' ? (lit ? 'Candle lit alone' : 'Candle out alone')
              : watched ? 'Watched alone' : 'Unseen alone';
          for (const solved of [true, false]) {
            const seat = solved ? 'read' : 'retry';
            const a = file.view(seat, 'BREATHER_1');
            assert.equal(a.title, 'The ' + names.first[first]);
            assert.ok(a.prompt.length <= 61);
            assert.equal(a.cards.length, 4);
            for (const c of a.cards)
              assert.equal(c.moved, (cause === 'eye' || c.lit === lit) && (cause === 'light' || c.watched === watched));
            const answer = a.options.find(o => (o.label === key) === solved);
            assert.ok(file.answer(seat, 'BREATHER_1', a.caseId, answer.id));
            const recap = file.view(seat, 'R2');
            assert.equal(recap.correct, solved);
            assert.ok(recap.feedback.length <= 60, recap.feedback);
            const b = file.view(seat, 'BREATHER_2');
            assert.equal(b.title, 'The ' + names.second[second]);
            assert.ok(b.prompt.length <= 61, b.prompt);
            assert.equal(b.cards.length, solved ? 0 : 4);
            const lightChoice = cause === 'light' || (cause === 'both' && (retry === 'light') !== solved);
            const stop = lightChoice ? (lit ? 'Snuff the candle' : 'Light the candle')
              : watched ? 'Turn cameras away' : 'Aim a camera at it';
            if (keepLight) assert.notEqual(stop, 'Snuff the candle', haunt);
            if (keepGaze) assert.notEqual(stop, 'Turn cameras away', haunt);
            const prediction = b.options.find(o => (o.label === stop) === solved);
            assert.ok(file.answer(seat, 'BREATHER_2', b.caseId, prediction.id));
            const result = file.view(seat, 'BREATHER_2');
            assert.equal(result.correct, solved);
            assert.ok(result.feedback.length <= 140, result.feedback);
            const outcome = file.view(seat, 'R3');
            assert.ok(outcome.feedback.includes(names.second[second]));
            assert.ok(outcome.feedback.length <= 60, outcome.feedback);
          }
        }
  }
  assert.equal(accepted, 10_784);
  assert.equal(rejected, 2_272);
});
