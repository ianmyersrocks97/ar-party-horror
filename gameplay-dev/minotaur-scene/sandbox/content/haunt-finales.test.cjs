'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const { layouts } = require('../contract.cjs');

function rig(room, scenarioId, count = 2) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `fin-${++serial}` });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], scenarioId);
  const holds = {};
  const cmd = (id, type, payload = {}, commandId = `c-${++serial}`) =>
    rt.command({ actor: id, generation: rt.state.generation, commandId, type, payload });
  const move = (id, to) => {
    const q = [[rt.state.players[id].nodeRole, []]], seen = new Set();
    while (q.length) {
      const [at, steps] = q.shift();
      if (at === to) { steps.forEach(nodeRole => cmd(id, 'move', { nodeRole })); return; }
      seen.add(at);
      for (const [a, b] of room.graph.edges) {
        const next = a === at ? b : b === at ? a : null;
        if (next && !seen.has(next)) q.push([next, [...steps, next]]);
      }
    }
    throw Error(`No route to ${to}`);
  };
  const begin = (id, role) => {
    const input = { seq: ++serial, holdId: `h-${serial}` };
    holds[id] = input;
    cmd(id, 'begin', { role, ...input });
    return input;
  };
  const release = id => cmd(id, 'release', holds[id]);
  const confirm = id => cmd(id, 'confirm', holds[id]);
  const advance = (ms, renewIds = []) => {
    for (let left = ms; left > 0;) {
      const delta = Math.min(left, 500);
      now += delta;
      left -= delta;
      for (const id of renewIds) rt.command({ actor: id, generation: rt.state.generation, commandId: `r-${++serial}`, type: 'renew', payload: holds[id] });
      rt.tick();
    }
  };
  const suppressBoss = (id = ids[0]) => {
    for (const itemId of ['r2-d209-01', 'r2-d209-02', 'r2-d209-08']) {
      move(id, rt.state.items[itemId].nodeRole);
      cmd(id, 'acquire', { itemId });
      cmd(id, 'use', { itemId, target: 'boss' });
    }
  };
  return { rt, ids, cmd, move, begin, release, confirm, advance, suppressBoss, get now() { return now; }, setNow: v => { now = v; } };
}

test('H8-01 Golem wins on forehead wipe while down and fails after three un-wiped recoveries', () => {
  const r = rig(layouts[0], 'H8-01.golem-wipe', 1);
  r.move('p1', 'mouth');
  assert.throws(() => r.begin('p1', 'golem-wipe'), /knocked down/);
  r.suppressBoss('p1');
  r.move('p1', 'mouth');
  assert.equal(r.rt.state.objective.downed, true);
  assert.equal(r.rt.state.objective.falls, 1);
  r.begin('p1', 'golem-wipe');
  r.advance(2999, ['p1']);
  r.confirm('p1');
  assert.equal(r.rt.state.lifecycle, 'RUNNING');
  r.advance(1, ['p1']);
  r.confirm('p1');
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');

  const f = rig(layouts[0], 'H8-01.golem-wipe', 1);
  for (let i = 1; i <= 3; i++) {
    f.rt.state.effects.suppressionUntil = f.now + 2000;
    f.rt.tick();
    assert.equal(f.rt.state.objective.downed, true);
    f.advance(2000);
    if (i < 3) {
      assert.equal(f.rt.state.lifecycle, 'RUNNING');
      assert.equal(f.rt.state.objective.recoveries, i);
    }
  }
  assert.equal(f.rt.state.lifecycle, 'FAILED');
  assert.equal(f.rt.state.objective.failure, 'GOLEM_RECOVERED_X3');
});

test('H1-02 Hulking Brute barricade break cancels wipe; re-board restores and wipe wins', () => {
  const r = rig(layouts[0], 'H1-02.lay-them-to-rest', 2);
  r.cmd('p2', 'action', { action: 'h1-brute-hit' });
  r.cmd('p2', 'action', { action: 'h1-brute-hit' });
  r.cmd('p2', 'action', { action: 'h1-brute-hit' });
  assert.equal(r.rt.state.objective.barricadeHealth, 0);
  r.suppressBoss('p1');
  r.move('p1', 'mouth');
  assert.throws(() => r.begin('p1', 'brute-wipe'), /barricade stands/);
  r.move('p2', 'tribute-door');
  r.begin('p2', 'brute-barricade');
  r.advance(10000, ['p2']);
  r.confirm('p2');
  assert.equal(r.rt.state.objective.barricadeHealth, 50);
  r.rt.state.effects.suppressionUntil = r.now + 2000;
  r.rt.tick();
  r.begin('p1', 'brute-wipe');
  r.advance(3000, ['p1']);
  r.confirm('p1');
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('H4-03 Drowned Ghost supports solo sequential and multiplayer distinct-role resets', () => {
  const solo = rig(layouts[0], 'H4-03.drowned-seal', 1);
  assert.equal(solo.rt.state.objective.solo, true);
  assert.equal(solo.rt.state.objective.remainingMs, 240000);
  solo.move('p1', 'tribute-door');
  solo.begin('p1', 'drowned-salt');
  solo.advance(5000, ['p1']);
  solo.confirm('p1');
  assert.equal(solo.rt.state.objective.saltComplete, true);
  solo.move('p1', 'mouth');
  solo.begin('p1', 'drowned-pour');
  solo.advance(3000, ['p1']);
  solo.confirm('p1');
  assert.equal(solo.rt.state.objective.pourComplete, true);
  solo.move('p1', 'hall');
  solo.cmd('p1', 'action', { action: 'h4-pickup-drowned-item' });
  solo.move('p1', 'corner-b');
  solo.begin('p1', 'drowned-place');
  solo.advance(2999, ['p1']);
  solo.confirm('p1');
  assert.equal(solo.rt.state.lifecycle, 'RUNNING', 'carrying adds +50% channel duration');
  solo.advance(1, ['p1']);
  solo.confirm('p1');
  assert.equal(solo.rt.state.lifecycle, 'COMPLETE');

  const mp = rig(layouts[0], 'H4-03.drowned-seal', 2);
  mp.move('p1', 'tribute-door');
  mp.begin('p1', 'drowned-salt');
  mp.release('p1');
  assert.equal(mp.rt.state.objective.waterLevel, 1);
  assert.equal(mp.rt.state.objective.attempt, 1);
  mp.begin('p1', 'drowned-salt');
  mp.advance(5000, ['p1']);
  mp.confirm('p1');
  mp.move('p2', 'mouth');
  mp.begin('p2', 'drowned-pour');
  mp.advance(3000, ['p2']);
  mp.confirm('p2');
  mp.move('p2', 'hall');
  mp.cmd('p2', 'action', { action: 'h4-pickup-drowned-item' });
  mp.move('p2', 'corner-b');
  mp.begin('p2', 'drowned-place');
  mp.advance(3000, ['p2']);
  mp.confirm('p2');
  assert.equal(mp.rt.state.lifecycle, 'COMPLETE');
});

test('H2-02 Shoggoth cures Chosen, breaks to intensified R2, fails if Chosen killed, and banishes', () => {
  const r = rig(layouts[0], 'H2-02.shoggoth-banish', 2);
  assert.equal(r.rt.state.objective.chosenId, 'p2');
  r.move('p1', 'hall');
  r.cmd('p1', 'action', { action: 'h2-cure-chosen' });
  r.move('p1', 'spine');
  r.cmd('p1', 'action', { action: 'h2-speak-true-name' });
  r.begin('p1', 'shoggoth-mirror');
  r.begin('p2', 'shoggoth-circle');
  r.advance(1000, ['p1', 'p2']);
  r.release('p2');
  assert.equal(r.rt.state.objective.stage, 'r2-intensified');
  assert.equal(r.rt.state.objective.tier, 1);
  assert.equal(r.rt.state.objective.trueNameSpoken, false);
  r.cmd('p1', 'action', { action: 'h2-speak-true-name' });
  r.begin('p1', 'shoggoth-mirror');
  r.begin('p2', 'shoggoth-circle');
  r.advance(5000, ['p1', 'p2']);
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');

  const f = rig(layouts[0], 'H2-02.shoggoth-banish', 2);
  for (let i = 0; i < 5; i++) f.cmd('p2', 'damage', { kind: 'health', amount: 20 });
  assert.equal(f.rt.state.lifecycle, 'FAILED');
  assert.equal(f.rt.state.objective.failure, 'CHOSEN_KILLED');
});

test('H5-01 Demon Lord loophole breaks signed bargain, circle break pauses + Reaper marks, majority sign fails', () => {
  const r = rig(layouts[0], 'H5-01.demon-banish', 3);
  r.cmd('p1', 'action', { action: 'h5-sign-bargain' });
  r.move('p1', 'spine');
  r.begin('p1', 'demon-loophole');
  r.advance(10000, ['p1']);
  r.confirm('p1');
  assert.deepEqual(r.rt.state.objective.signedBy, []);
  r.cmd('p1', 'action', { action: 'h5-speak-true-name' });
  r.cmd('p3', 'damage', { kind: 'health', amount: 20 });
  r.begin('p1', 'demon-banish');
  r.begin('p2', 'demon-circle');
  r.begin('p3', 'demon-circle');
  r.advance(1000, ['p1', 'p2', 'p3']);
  r.release('p2');
  assert.equal(r.rt.state.objective.reaperMark, 'p3');
  assert.equal(r.rt.state.objective.banishElapsed, 1000);
  r.begin('p2', 'demon-circle');
  r.advance(1000, ['p1', 'p2', 'p3']);
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');

  const f = rig(layouts[0], 'H5-01.demon-banish', 2);
  f.cmd('p1', 'action', { action: 'h5-sign-bargain' });
  f.cmd('p2', 'action', { action: 'h5-sign-bargain' });
  assert.equal(f.rt.state.lifecycle, 'FAILED');
  assert.equal(f.rt.state.objective.failure, 'BARGAIN_MAJORITY_SIGNED');
});

test('H6-03 Werewolf wins via restraint hold and via 3 silver hits while stunned', () => {
  const r = rig(layouts[0], 'H6-03.werewolf-restraint', 2);
  r.move('p1', 'mouth');
  r.move('p2', 'mouth');
  r.cmd('p1', 'action', { action: 'h6-silver-hit' });
  r.cmd('p1', 'action', { action: 'h6-calm-bowl' });
  r.begin('p1', 'wolf-hold-a');
  r.begin('p2', 'wolf-hold-b');
  r.advance(3999, ['p1', 'p2']);
  assert.equal(r.rt.state.lifecycle, 'RUNNING');
  r.advance(1, ['p1', 'p2']);
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');

  const s = rig(layouts[0], 'H6-03.werewolf-restraint', 2);
  s.move('p1', 'mouth');
  s.cmd('p1', 'action', { action: 'h6-silver-hit' });
  s.cmd('p1', 'action', { action: 'h6-silver-hit' });
  s.cmd('p1', 'action', { action: 'h6-silver-hit' });
  s.cmd('p1', 'action', { action: 'h6-silver-hit' });
  assert.equal(s.rt.state.lifecycle, 'COMPLETE');
});

test('H7-03 Guardian Wakes requires 3 webs, true name, stun, and a distinct wiper', () => {
  const r = rig(layouts[0], 'H7-03.guardian-wakes', 2);
  for (const [role, node] of [['web-1', 'hall-fork'], ['web-2', 'corner-a'], ['web-3', 'corner-b']]) {
    r.move('p1', node);
    r.begin('p1', role);
    r.advance(2000, ['p1']);
    r.confirm('p1');
  }
  r.move('p1', 'spine');
  r.cmd('p1', 'action', { action: 'h7-speak-true-name' });
  r.suppressBoss('p1');
  r.move('p1', 'mouth');
  r.move('p2', 'mouth');
  assert.throws(() => r.begin('p1', 'guardian-wipe'), /different player/);
  r.begin('p2', 'guardian-wipe');
  r.advance(3000, ['p2']);
  r.confirm('p2');
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('H9-02 Fairy Queen enforces circle vote removal failure and simultaneous ward banish', () => {
  const r = rig(layouts[0], 'H9-02.fairy-vote', 2);
  r.cmd('p1', 'action', { action: 'h9-vote-changeling' });
  r.move('p1', 'spine');
  r.cmd('p1', 'action', { action: 'h9-speak-true-name' });
  r.begin('p1', 'fairy-ward');
  r.move('p2', 'mouth');
  r.begin('p2', 'fairy-banish');
  r.advance(2000, ['p1', 'p2']);
  r.confirm('p2');
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');

  const f = rig(layouts[0], 'H9-02.fairy-vote', 2);
  f.cmd('p1', 'action', { action: 'h9-vote-wrong' });
  assert.equal(f.rt.state.lifecycle, 'FAILED');
  assert.equal(f.rt.state.objective.failure, 'FAIRY_TOOK_PARTY');
});

test('H9-03 Jotunn Troll enforces ordered riddles, petrify/bless, circuit, and warded crossing', () => {
  const r = rig(layouts[0], 'H9-03.troll-toll', 2);
  r.cmd('p1', 'action', { action: 'h9-riddle-1' });
  r.cmd('p2', 'action', { action: 'h9-riddle-wrong' });
  assert.deepEqual(r.rt.state.objective.petrified, ['p2']);
  assert.throws(() => r.cmd('p2', 'action', { action: 'h9-riddle-2' }), /Petrified/);
  r.cmd('p1', 'action', { action: 'h9-bless-stone' });
  assert.deepEqual(r.rt.state.objective.petrified, []);
  r.cmd('p2', 'action', { action: 'h9-riddle-2' });
  r.cmd('p1', 'action', { action: 'h9-riddle-3' });
  r.move('p1', 'corner-a');
  r.begin('p1', 'troll-circuit');
  r.advance(3000, ['p1']);
  r.confirm('p1');
  r.move('p2', 'spine');
  r.begin('p2', 'troll-ward');
  r.move('p1', 'tribute-door');
  r.begin('p1', 'troll-bridge');
  r.advance(2000, ['p1', 'p2']);
  r.confirm('p1');
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('H8-03 Flood Watchman receives private 5s-lead warning and downed Watchman broadcasts to party', () => {
  const r = rig(layouts[0], 'H8-03.high-water', 2);
  assert.equal(r.rt.state.objective.watchmanId, 'p1');
  r.cmd('p1', 'action', { action: 'flood-plan-rise' });
  const wView = r.rt.snapshot('p1');
  const p2View = r.rt.snapshot('p2');
  assert.equal(wView.players.p1.floodWarning.length, 1);
  assert.equal(wView.players.p1.floodWarning[0].audienceMode, 'watchman');
  assert.equal(wView.players.p2.floodWarning, undefined);
  assert.equal(p2View.players.p2.floodWarning.length, 0);
  assert.equal(p2View.objective.watchmanId, undefined, 'watchmanId must not leak to non-watchman');
  assert.equal(p2View.events.some(e => e.type === 'flood-rise-planned'), false, 'flood-rise-planned must stay private to watchman');
  assert.equal(JSON.stringify(p2View.events).includes('riseAt'), false);
  assert.equal(JSON.stringify(p2View.events).includes('warningAt'), false);
  assert.equal(JSON.stringify(p2View.events).includes('watchmanId'), false);
  for (let i = 0; i < 5; i++) r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  const afterDown = r.rt.snapshot('p2');
  assert.equal(afterDown.players.p2.floodWarning.length, 1);
  assert.equal(afterDown.players.p2.floodWarning[0].audienceMode, 'party');
  const saved = Checkpoints.pack({ runtime: r.rt, tokens: new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]), opened: r.now });
  assert.doesNotThrow(() => Checkpoints.validate(saved));
});

test('checkpoint unpack cancels holds without firing H4-03 waterLevel or H8-01 recovery penalties', () => {
  const d = rig(layouts[0], 'H4-03.drowned-seal', 2);
  d.move('p1', 'tribute-door');
  d.begin('p1', 'drowned-salt');
  const dTokens = new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]);
  const dSaved = Checkpoints.pack({ runtime: d.rt, tokens: dTokens, opened: d.now });
  const dRestored = Checkpoints.unpack(dSaved, { now: () => d.now });
  assert.equal(dRestored.runtime.state.objective.waterLevel, 0);
  assert.equal(dRestored.runtime.state.objective.attempt, 0);

  const g = rig(layouts[0], 'H8-01.golem-wipe', 1);
  g.rt.state.effects.suppressionUntil = g.now + 2000;
  g.rt.tick();
  g.move('p1', 'mouth');
  g.begin('p1', 'golem-wipe');
  const gTokens = new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }]]);
  const gSaved = Checkpoints.pack({ runtime: g.rt, tokens: gTokens, opened: g.now });
  const gRestored = Checkpoints.unpack(gSaved, { now: () => g.now });
  assert.equal(gRestored.runtime.state.objective.recoveries, 0);
});

test('catalog exposes 27 scenarios including all 9 Wave 1 haunt finales', () => {
  assert.equal(C.scenarios.length, 27);
  for (const id of ['H8-01.golem-wipe', 'H1-02.lay-them-to-rest', 'H4-03.drowned-seal', 'H2-02.shoggoth-banish', 'H5-01.demon-banish', 'H6-03.werewolf-restraint', 'H7-03.guardian-wakes', 'H9-02.fairy-vote', 'H9-03.troll-toll']) {
    assert.ok(C.scenarios.some(s => s.id === id), id);
  }
});
