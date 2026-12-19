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
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `w2-${++serial}` });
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

test('H0-01 Minotaur wins via 3 stunned falls (wall-stun + threshold-stun) and via thread exit', () => {
  const r = rig(layouts[0], 'H0-01.minotaur-labyrinth', 1);
  r.move('p1', 'mouth');
  assert.throws(() => r.begin('p1', 'minotaur-strike'), /Stun the Minotaur/);
  assert.throws(() => r.cmd('p1', 'action', { action: 'h0-sidestep' }), /telegraph/);
  r.cmd('p1', 'action', { action: 'h0-charge-telegraph' });
  r.cmd('p1', 'action', { action: 'h0-sidestep' });
  r.cmd('p1', 'action', { action: 'h0-stun-strike' });
  assert.equal(r.rt.state.objective.falls, 1);
  r.begin('p1', 'minotaur-strike');
  r.advance(1499, ['p1']);
  r.confirm('p1');
  assert.equal(r.rt.state.objective.falls, 1);
  r.advance(1, ['p1']);
  r.confirm('p1');
  assert.equal(r.rt.state.objective.falls, 2);
  r.advance(600);
  assert.throws(() => r.cmd('p1', 'action', { action: 'h0-stun-strike' }), /Stun the Minotaur/);
  r.suppressBoss('p1');
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
  assert.equal(r.rt.state.objective.falls, 3);

  const esc = rig(layouts[0], 'H0-01.minotaur-labyrinth', 2);
  esc.move('p1', 'tribute-door');
  esc.begin('p1', 'thread-exit');
  esc.advance(5000, ['p1']);
  esc.confirm('p1');
  assert.equal(esc.rt.state.objective.threadLaid, true);
  assert.equal(esc.rt.state.lifecycle, 'RUNNING');
  esc.move('p2', 'tribute-door');
  assert.equal(esc.rt.state.lifecycle, 'COMPLETE');
});

test('H5-03 Cerberus wins via witnessed tributes + gate, wins via mirror banish, and fails on 3 mark tags', () => {
  const r = rig(layouts[0], 'H5-03.cerberus-gate', 2);
  r.move('p1', 'tribute-door');
  assert.throws(() => r.begin('p1', 'cerberus-tribute'), /witness/);
  r.move('p2', 'tribute-door');
  for (let i = 1; i <= 3; i++) {
    r.begin('p1', 'cerberus-tribute');
    r.advance(2000, ['p1']);
    r.confirm('p1');
    assert.equal(r.rt.state.objective.tributesDelivered, i);
  }
  r.begin('p1', 'cerberus-gate');
  r.advance(2000, ['p1']);
  r.confirm('p1');
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');

  const b = rig(layouts[0], 'H5-03.cerberus-gate', 2);
  b.move('p1', 'spine');
  b.cmd('p1', 'action', { action: 'h5-cerberus-true-name' });
  assert.throws(() => b.begin('p1', 'cerberus-mirror'), /Suppress Cerberus/);
  b.suppressBoss('p1');
  b.move('p1', 'spine');
  b.begin('p1', 'cerberus-mirror');
  b.advance(2000, ['p1']);
  b.confirm('p1');
  assert.equal(b.rt.state.lifecycle, 'COMPLETE');

  const f = rig(layouts[0], 'H5-03.cerberus-gate', 2);
  f.cmd('p1', 'action', { action: 'h5-cerberus-tag' });
  f.cmd('p1', 'action', { action: 'h5-cerberus-tag' });
  assert.equal(f.rt.state.lifecycle, 'RUNNING');
  f.cmd('p1', 'action', { action: 'h5-cerberus-tag' });
  assert.equal(f.rt.state.lifecycle, 'FAILED');
  assert.equal(f.rt.state.objective.failure, 'CERBERUS_TRIBUTE_TAKEN');
});

test('H7-02 Kraken requires cleared hall-fork and dual light holders before blessed water throw or D02 item use', () => {
  const r = rig(layouts[0], 'H7-02.kraken-head', 3);
  r.move('p1', 'mouth');
  r.move('p2', 'mouth');
  r.move('p3', 'mouth');
  r.begin('p1', 'kraken-light-a');
  r.begin('p2', 'kraken-light-b');
  assert.throws(() => r.cmd('p3', 'action', { action: 'h7-throw-water' }), /denied/);
  r.release('p1');
  r.move('p1', 'hall-fork');
  r.begin('p1', 'kraken-clear');
  r.advance(2000, ['p1', 'p2']);
  r.confirm('p1');
  assert.equal(r.rt.state.objective.nodeDenied, false);
  r.move('p1', 'mouth');
  r.begin('p1', 'kraken-light-a');
  r.cmd('p3', 'action', { action: 'h7-throw-water' });
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');

  const itemRun = rig(layouts[0], 'H7-02.kraken-head', 3);
  itemRun.move('p3', itemRun.rt.state.items['r2-d02-01'].nodeRole);
  itemRun.cmd('p3', 'acquire', { itemId: 'r2-d02-01' });
  itemRun.move('p1', 'hall-fork');
  itemRun.begin('p1', 'kraken-clear');
  itemRun.advance(2000, ['p1']);
  itemRun.confirm('p1');
  itemRun.move('p1', 'mouth');
  itemRun.move('p2', 'mouth');
  itemRun.move('p3', 'mouth');
  itemRun.begin('p1', 'kraken-light-a');
  itemRun.begin('p2', 'kraken-light-b');
  itemRun.cmd('p3', 'world', { action: 'apply-status', data: { subjectType: 'anchor', subjectId: 'mouth', type: 'curse', durationMs: 10000 } });
  itemRun.cmd('p3', 'use', { itemId: 'r2-d02-01', target: 'anchor:mouth' });
  assert.equal(itemRun.rt.state.lifecycle, 'COMPLETE');
});

test('H8-02 Pharaoh Mummy enforces solo two-fire rule, mummy blocking, and multiplayer simultaneous burn', () => {
  const solo = rig(layouts[0], 'H8-02.pharaoh-burn', 1);
  assert.equal(solo.rt.state.objective.soloDraftTwoFire, true);
  solo.move('p1', 'mouth');
  solo.cmd('p1', 'action', { action: 'h8-spawn-mummy' });
  solo.begin('p1', 'pharaoh-fire-1');
  solo.advance(3000, ['p1']);
  solo.confirm('p1');
  assert.deepEqual(solo.rt.state.objective.soloFiresLit, []);
  solo.cmd('p1', 'action', { action: 'h8-clear-mummy' });
  solo.begin('p1', 'pharaoh-fire-1');
  solo.advance(3000, ['p1']);
  solo.confirm('p1');
  assert.deepEqual(solo.rt.state.objective.soloFiresLit, ['pharaoh-fire-1']);
  solo.begin('p1', 'pharaoh-fire-2');
  solo.advance(3000, ['p1']);
  solo.confirm('p1');
  assert.equal(solo.rt.state.lifecycle, 'COMPLETE');

  const mp = rig(layouts[0], 'H8-02.pharaoh-burn', 3);
  assert.equal(mp.rt.state.objective.requiredBurners, 3);
  mp.move('p1', 'mouth');
  mp.move('p2', 'mouth');
  mp.move('p3', 'mouth');
  mp.begin('p1', 'pharaoh-fire-1');
  mp.begin('p2', 'pharaoh-fire-2');
  mp.begin('p3', 'pharaoh-fire-3');
  mp.advance(2000, ['p1', 'p2', 'p3']);
  mp.cmd('p1', 'action', { action: 'h8-spawn-mummy' });
  mp.advance(1000, ['p1', 'p2', 'p3']);
  assert.equal(mp.rt.state.lifecycle, 'RUNNING');
  mp.cmd('p1', 'action', { action: 'h8-clear-mummy' });
  mp.advance(3000, ['p1', 'p2', 'p3']);
  assert.equal(mp.rt.state.lifecycle, 'COMPLETE');
});

test('H0-03 Humming Clown tell deals 20 damage when un-dodged, dodges cleanly, and wins on 3 suppressed strikes', () => {
  const r = rig(layouts[0], 'H0-03.humming-clown', 1);
  r.cmd('p1', 'action', { action: 'h0-clown-throw' });
  r.advance(500);
  r.cmd('p1', 'action', { action: 'h0-clown-dodge' });
  r.advance(600);
  assert.equal(r.rt.state.players.p1.health, 100);
  r.cmd('p1', 'action', { action: 'h0-clown-throw' });
  r.advance(1000);
  assert.equal(r.rt.state.players.p1.health, 80);

  r.move('p1', 'mouth');
  assert.throws(() => r.begin('p1', 'clown-strike'), /Suppress the clown/);
  for (let i = 1; i <= 3; i++) {
    r.rt.state.effects.suppressionUntil = r.now + 2000;
    r.begin('p1', 'clown-strike');
    r.advance(1500, ['p1']);
    r.confirm('p1');
    assert.equal(r.rt.state.objective.hits, i);
  }
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('Wave 2 scenarios checkpoint cleanly and catalog exposes 27 scenarios', () => {
  assert.equal(C.scenarios.length, 27);
  for (const id of ['H0-01.minotaur-labyrinth', 'H5-03.cerberus-gate', 'H7-02.kraken-head', 'H8-02.pharaoh-burn', 'H0-03.humming-clown']) {
    assert.ok(C.scenarios.some(s => s.id === id), id);
  }
  const r = rig(layouts[0], 'H0-01.minotaur-labyrinth', 1);
  r.cmd('p1', 'action', { action: 'h0-charge-telegraph' });
  const saved = Checkpoints.pack({ runtime: r.rt, tokens: new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }]]), opened: r.now });
  assert.doesNotThrow(() => Checkpoints.validate(saved));
  const restored = Checkpoints.unpack(saved, { now: () => r.now });
  assert.equal(restored.runtime.state.objective.chargeTelegraphed, true);
});
