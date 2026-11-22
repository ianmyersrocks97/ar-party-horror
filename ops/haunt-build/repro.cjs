'use strict';
/* Injected-clock reproduction for H4-01 seance-banish and H4-02 noose-cut bugs.
   Runs standalone with a fake `now` clock. No gameplay edited, no server restarted. */
const assert = require('node:assert/strict');
const H = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/haunt-handlers.cjs');
const { ContentRuntime } = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs');
const { layouts } = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/contract.cjs');
const Storage = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/storage.cjs');
const fs = require('fs');
const crypto = require('node:crypto');

const room = layouts[0];
let now = 0, seq = 0;

function rig(scenarioId, count = 2) {
  const rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => now, id: () => 'session' });
  const ids = Array.from({ length: count }, (_, i) => `p${i}`);
  ids.forEach(id => rt.join(id));
  rt.state.scenarioId = scenarioId;
  rt.state.lifecycle = 'RUNNING';
  H.start(rt);
  const move = (id, node) => {
    const q = [[rt.state.players[id].nodeRole, []]], seen = new Set();
    while (q.length) {
      const [at, path] = q.shift();
      if (at === node) { for (const next of path) rt.move(id, next); return; }
      seen.add(at);
      for (const [a, b] of room.graph.edges) {
        const next = a === at ? b : b === at ? a : null;
        if (next && !seen.has(next)) q.push([next, [...path, next]]);
      }
    }
    throw Error(`No route to ${node}`);
  };
  const holds = {};
  const begin = (id, role, input = {}) => {
    const value = { seq: input.seq ?? ++seq, holdId: input.holdId ?? `h${seq}` };
    holds[id] = value;
    rt.begin(id, role, value);
    H.tick(rt, now);
    return value;
  };
  const advance = ms => {
    for (let left = ms; left > 0;) {
      const delta = Math.min(left, 500); now += delta; left -= delta;
      for (const [id, h] of Object.entries(holds)) rt.renew(id, h);
      H.tick(rt, now);
    }
  };
  return { rt, ids, move, begin, advance, holds, get now() { return now; } };
}

const results = { checks: [], failures: [] };
function check(name, cond, extra = {}) {
  results.checks.push({ name, pass: !!cond, extra });
  if (!cond) results.failures.push({ name, extra });
}

// ============ H4-01: true name spoken before holds arms validSince early ============
{
  const r = rig('H4-01.seance-banish');
  r.move('p0', 'spine'); r.move('p1', 'hall');
  H.action(r.rt, 'p0', 'h4-present-keepsake');
  H.action(r.rt, 'p0', 'h4-speak-true-name'); // sets validSince BEFORE any holds armed
  H.tick(r.rt, r.now); // tick runs with no holds -> reset block clears state
  const o = r.rt.state.objective;
  check('H4-01 validSince null while unarmed (not counting)', o.validSince === null, { validSince: o.validSince });
  check('H4-01 BUG: trueName cleared by pre-hold tick (snapshot clears name)', o.trueNameSpoken === false, { trueNameSpoken: o.trueNameSpoken, note: 'nothing armed yet, yet trueName was wiped' });
  check('H4-01 BUG: stage reset to stage-2 by pre-hold tick though nothing armed', o.stage === 'stage-2', { stage: o.stage, note: 'reset fired with no armed attempt' });
  check('H4-01 BUG: keepsake cleared by pre-hold tick', o.keepsakePresented === false, {});
  check('H4-01 BUG: carrier cleared by pre-hold tick', o.carrierId === null, {});

  // Correct natural sequence: arm prerequisites, THEN speak true name, THEN continuous 5s hold -> banish.
  H.action(r.rt, 'p0', 'h4-present-keepsake');
  r.begin('p0', 'mirror-caller'); r.begin('p1', 'circle');
  H.action(r.rt, 'p0', 'h4-speak-true-name');
  check('H4-01 validSince starts only after arming + true name', r.rt.state.objective.validSince === r.now, { validSince: r.rt.state.objective.validSince, now: r.now });
  r.advance(4999);
  check('H4-01 not banished before 5s continuous', r.rt.state.lifecycle === 'RUNNING', {});
  r.advance(1);
  check('H4-01 banished after 5s continuous hold', r.rt.state.lifecycle === 'COMPLETE', {});
  check('H4-01 seance-banished event fired', r.rt.state.events.some(e => e.type === 'seance-banished'), {});
}

// ============ H4-02: cut must accrue 3s under ACTIVE light; pre-light cut does not count ============
{
  const r = rig('H4-02.noose-cut');
  for (const id of r.ids) r.move(id, 'hall-fork');
  // Begin both (attemptActors set only when light && cut present simultaneously).
  const light = r.begin('p0', 'noose-light');
  const cut = r.begin('p1', 'noose-cut');
  r.advance(3000);
  H.confirm(r.rt, 'p1', r.rt.state.objective.holds.p1);
  check('H4-02 cutComplete true after 3s (light active from t=0)', r.rt.state.objective.cutComplete === true, { cutComplete: r.rt.state.objective.cutComplete });
  // Release cut immediately after completing, before light completes.
  r.rt.release('p1', r.holds.p1); H.tick(r.rt, r.now);
  check('H4-02 cut released before light completes', r.rt.state.objective.holds.p1 === undefined, {});
  // Light continues; cutComplete sticky => light finishes with 0s cut-under-light (BUG).
  r.advance(2000);
  H.confirm(r.rt, 'p0', r.rt.state.objective.holds.p0);
  check('H4-02 BUG: light confirms with cut released (0s cut-under-light)', r.rt.state.lifecycle === 'COMPLETE', { lifecycle: r.rt.state.lifecycle });
}

// ============ H4-02: correct sequence needs cut to survive under light ============
{
  const r = rig('H4-02.noose-cut');
  for (const id of r.ids) r.move(id, 'hall-fork');
  const light = r.begin('p0', 'noose-light');
  const cut = r.begin('p1', 'noose-cut');
  r.advance(3000);
  H.confirm(r.rt, 'p1', r.rt.state.objective.holds.p1);
  check('H4-02 cutComplete true after 3s', r.rt.state.objective.cutComplete === true, {});
  // Keep cut held under light; light completes after 5s total -> banish.
  r.advance(5000);
  H.confirm(r.rt, 'p0', r.rt.state.objective.holds.p0);
  check('H4-02 correct sequence banishes', r.rt.state.lifecycle === 'COMPLETE', {});
  check('H4-02 hanged-ghost-banished event fired', r.rt.state.events.some(e => e.type === 'hanged-ghost-banished'), {});
}

// ============ H4-02: interval overlap, reconnect, stopped state ============
{
  const r = rig('H4-02.noose-cut');
  for (const id of r.ids) r.move(id, 'hall-fork');
  const light = r.begin('p0', 'noose-light'); const cut = r.begin('p1', 'noose-cut');
  r.advance(1000);
  r.rt.disconnect('p1'); H.tick(r.rt, r.now);
  check('H4-02 disconnect resets attemptActors', r.rt.state.objective.attemptActors === null, {});
  check('H4-02 disconnect cancels cut hold', r.rt.state.objective.holds.p1 === undefined, {});
  check('H4-02 disconnect tiers up', r.rt.state.objective.tier === 1, {});
  const r2 = rig('H4-02.noose-cut');
  for (const id of r2.ids) r2.move(id, 'hall-fork');
  r2.begin('p0', 'noose-light'); r2.begin('p1', 'noose-cut');
  r2.rt.stop('p0');
  check('H4-02 stopped lifecycle', r2.rt.state.lifecycle === 'STOPPED', {});
  check('H4-02 stopped clears holds', r2.rt.state.objective.holds.p0 === undefined && r2.rt.state.objective.holds.p1 === undefined, {});
  H.tick(r2.rt, r2.now);
  check('H4-02 tick no-op on stopped', r2.rt.state.lifecycle === 'STOPPED', {});
}

// ============ H4-01: valid attempt interrupted resets only after valid start ============
{
  const r = rig('H4-01.seance-banish');
  r.move('p0', 'spine'); r.move('p1', 'hall');
  H.action(r.rt, 'p0', 'h4-present-keepsake');
  r.begin('p0', 'mirror-caller'); r.begin('p1', 'circle');
  H.action(r.rt, 'p0', 'h4-speak-true-name');
  const vs = r.rt.state.objective.validSince;
  check('H4-01 validSince set after arming', vs !== null && vs === r.now, { validSince: vs, now: r.now });
  r.advance(2000);
  r.rt.release('p1', r.holds.p1); H.tick(r.rt, r.now);
  check('H4-01 valid attempt interrupted -> stage-2 reset', r.rt.state.objective.stage === 'stage-2', {});
  check('H4-01 valid attempt interrupted -> keepsake cleared', r.rt.state.objective.keepsakePresented === false, {});
  check('H4-01 valid attempt interrupted -> trueName cleared', r.rt.state.objective.trueNameSpoken === false, {});
  check('H4-01 valid attempt interrupted -> carrier cleared', r.rt.state.objective.carrierId === null, {});
  check('H4-01 seance-stage-reset event fired', r.rt.state.events.some(e => e.type === 'seance-stage-reset'), {});
}

function digestOf(path) { return crypto.createHash('sha256').update(fs.readFileSync(path,'utf8')).digest('hex'); }

const summary = {
  artifact: 'nemotron-haunt-diagnosis-v2',
  model: 'NVIDIA Nemotron Super',
  workdir: 'D:/AR-Party-Horror',
  checkedFiles: [
    'sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md:314 (H4 lines 314 onward)',
    'gameplay-dev/minotaur-scene/sandbox/content/haunt-handlers.cjs',
    'gameplay-dev/minotaur-scene/sandbox/content/haunt-definitions.json',
    'gameplay-dev/minotaur-scene/sandbox/content/haunt-handlers.test.cjs',
    'gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs',
    'ops/haunt-build/sol-audit.json (read; sol-integration-review.json NOT present)'
  ],
  sourceHashes: {
    'gap-lane-02-boss-fights-fleshed-20261110.md': digestOf('D:/AR-Party-Horror/sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md'),
    'haunt-handlers.cjs': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/haunt-handlers.cjs'),
    'haunt-definitions.json': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/haunt-definitions.json'),
    'haunt-handlers.test.cjs': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/haunt-handlers.test.cjs'),
    'runtime.cjs': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs'),
    'sol-audit.json': digestOf('D:/AR-Party-Horror/ops/haunt-build/sol-audit.json')
  },
  specSourceLines: {
    'H4-01': 'gap-lane-02-boss-fights-fleshed-20261110.md:314-319 — Caller true name aloud + light on the mirror 5s; all players hold circle while ONE carries keepsake to mirror',
    'H4-02': 'gap-lane-02-boss-fights-fleshed-20261110.md:314 — second performs cut hold 3s; light holds 5s; if light drops or cut interrupted, attempt resets'
  },
  findings: [
    { id: 'H4-01', bug: 'validSince set at true-name speak time, before caller+circle holds armed; tick reset block then clears name/keepsake/stage/carrier on next tick even though nothing was armed', source: 'haunt-handlers.cjs:149 (action), 40-58 (tick reset)', status: 'VERIFIED_BY_REPRO' },
    { id: 'H4-02', bug: 'cutComplete sticky after cutDurationMs; once attemptActors set (light+cut both present), cut can complete then be released while light continues to finish with 0s cut-under-light; pre-light cut-under-light not enforced', source: 'haunt-handlers.cjs:69-72 (attemptActors), 91-97 (confirm), 73-77 (tick still-held)', status: 'VERIFIED_BY_REPRO' }
  ],
  results,
  correctedLogic: {
    H4_01: 'Arm prerequisites (keepsake presented + true name spoken + caller at mirror + all other living connected players on circle + carrier === caller) BEFORE starting validSince; validSince begins when all holds present and continuous; reset to stage-2 only after a valid attempt (validSince counting) is interrupted; validSince = null while unarmed.',
    H4_02: 'Cut must accrue cutDurationMs (3s) while light is ACTIVE (other actor holding noose-light); pre-light cut time does not count; cutComplete must clear if cut releases before light completes; light needs lightDurationMs (5s) total under active cut; if light drops or cut interrupts, reset the attempt.'
  }
};

const out = JSON.stringify(summary, null, 2);
fs.writeFileSync('D:/AR-Party-Horror/ops/haunt-build/reviews/nemotron-haunt-diagnosis-v2.json', out, 'utf8');
console.log(out);
let failed = 0;
for (const c of results.checks) { console.log((c.pass ? 'PASS' : 'FAIL') + ' | ' + c.name + (c.extra.note ? ' :: ' + c.extra.note : '')); if (!c.pass) failed++; }
console.log(`\n${results.checks.length - failed}/${results.checks.length} checks passed`);
process.exit(failed ? 1 : 0);
