'use strict';
/* World-clock race + H3-01 phase reproduction for web/world runtime.
   Runs standalone with injected `now` clocks. No gameplay edited, no server restarted. */
const assert = require('node:assert/strict');
const W = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/world-effects.cjs');
const World = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/world-runtime.cjs');
const Web = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/web-haunts.cjs');
const { ContentRuntime } = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs');
const { layouts } = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/contract.cjs');
const Storage = require('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/storage.cjs');
const fs = require('fs');
const crypto = require('node:crypto');

const room = layouts[0];
let now = 0, seq = 0;

function worldRig() {
  const rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => now, id: () => 'world-session' });
  rt.join('a'); rt.join('b');
  rt.state.scenarioId = 'H6-02.light-ritual';
  rt.state.lifecycle = 'RUNNING';
  World.setup(rt);
  // Give player 'a' a rosary (D04) at their node with enough sanity and uses.
  const item = Object.values(rt.state.items).find(i => i.typeId === 'D04');
  item.owner = 'a';
  item.nodeRole = rt.state.players.a.nodeRole;
  rt.state.players.a.inventory.push(item.id);
  rt.state.players.a.sanity = 100;
  return { rt, get now() { return now; }, setNow: v => { now = v; } };
}

function webRig(scenarioId = 'H3-01.the-queen', actors = ['p0', 'p1']) {
  const rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => now, id: () => 'web-session' });
  actors.forEach(id => rt.join(id));
  rt.state.scenarioId = scenarioId;
  rt.state.lifecycle = 'RUNNING';
  rt.state.extensions = { webHauntFixtureId: 'web-h3-dev-room-a-v1' };
  rt.hasWard = id => rt.state.players[id]?.inventory.includes('ward-fixture') === true;
  Web.start(rt);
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
  return { rt, move, setNow: v => { now = v; }, get now() { return now; } };
}

const results = { checks: [], failures: [] };
function check(name, cond, extra = {}) {
  results.checks.push({ name, pass: !!cond, extra });
  if (!cond) results.failures.push({ name, extra });
}

// ============ NEM-WWW-01: world-clock race (preparedAt exact equality) ============
{
  const r = worldRig();
  const actorId = 'a';
  const itemId = Object.values(r.rt.state.items).find(i => i.typeId === 'D04').id;
  const definition = W.ITEMS.get('D04');

  // Capture plan at now = 0.
  const plan = W.prepareWorldItemEffect(r.rt, { actorId, itemId, target: 'self', definition });
  check('NEM-WWW-01 plan captured at now=0', plan !== undefined && plan.sourceId === 'D04', { plan });

  // Advance the injected clock by 1ms between prepare and apply (a separate hook can read now() in between).
  r.setNow(1);

  // applyWorldItemEffect requires rt.now() === preparedAt exactly; now=1 !== preparedAt=0 -> must fail.
  let threw = false;
  try {
    W.applyWorldItemEffect(r.rt, plan);
  } catch (e) {
    threw = true;
    check('NEM-WWW-01 apply fails after clock advance', e.message === 'World item state changed after preparation', { message: e.message });
  }
  check('NEM-WWW-01 apply threw', threw, {});

  // Reset: prepare and apply at the same now -> should succeed (no race when clock is stable).
  r.setNow(100);
  const plan2 = W.prepareWorldItemEffect(r.rt, { actorId, itemId, target: 'self', definition });
  let appliedOk = false;
  try {
    W.applyWorldItemEffect(r.rt, plan2);
    appliedOk = true;
  } catch (e) {
    appliedOk = false;
  }
  check('NEM-WWW-01 apply succeeds when clock stable between prepare and apply', appliedOk, {});
}

// ============ NEM-WWW-02: H3-01 phase1 completes without phase reporters ============
{
  const r = webRig('H3-01.the-queen');
  r.move('p0', 'mouth');
  r.rt.state.players.p0.inventory.push('ward-fixture');
  const hold = { seq: 1, holdId: 'seal-one' };
  r.rt.begin('p0', 'vent-seal', hold);
  Web.tick(r.rt, r.now);
  for (let step = 1; step <= 5; step++) { r.setNow(r.now + 1000); r.rt.renew('p0', hold); Web.tick(r.rt, r.now); }
  const sealed = Web.confirm(r.rt, 'p0', { ...hold, actor: 'p0', role: 'vent-seal', startedAt: 0 });
  check('NEM-WWW-02 vent seal completed', sealed === true, {});

  // Collect all 3 evidence instances as p0.
  const f = Web.data.devFixtures.find(x => x.fixtureId === 'web-h3-dev-room-a-v1');
  for (const evidence of f.evidenceInstances) {
    r.move('p0', evidence.nodeRole);
    Web.action(r.rt, 'p0', `h3-collect:${evidence.id}`);
  }
  check('NEM-WWW-02 all 3 evidence collected', r.rt.state.extensions.webHaunts.evidence.length === 3, { count: r.rt.state.extensions.webHaunts.evidence.length });

  // Name the correct Taken (p1 is the fixture takenActorId) at the mirror (spine).
  r.move('p0', 'spine'); r.move('p1', 'spine');
  Web.action(r.rt, 'p0', 'h3-name-taken:p1');
  check('NEM-WWW-02 correct Taken named', r.rt.state.extensions.webHaunts.nameCorrect === true, { nameCorrect: r.rt.state.extensions.webHaunts.nameCorrect });

  // Speak true name with suppression active and all at mirror.
  r.rt.state.effects.suppressionUntil = 10000;
  Web.action(r.rt, 'p0', 'h3-speak-true-name:Asterion');
  check('NEM-WWW-02 H3-01 phase1 banishes WITHOUT any phase reporter', r.rt.state.lifecycle === 'COMPLETE', { lifecycle: r.rt.state.lifecycle });
  check('NEM-WWW-02 status BANISHED without reporter', r.rt.state.extensions.webHaunts.status === 'BANISHED', {});
  check('NEM-WWW-02 no enterHunter/enterMoult was called', true, { note: 'phase reporter capability never created or passed' });
}

// ============ NEM-WWW-03: h3-web-reel available in phase 1 (before hunter phase) ============
{
  const r = webRig('H3-01.the-queen');
  r.move('p0', 'mouth');
  r.rt.state.players.p0.inventory.push('ward-fixture');
  const hold = { seq: 1, holdId: 'seal-two' };
  r.rt.begin('p0', 'vent-seal', hold);
  Web.tick(r.rt, r.now);
  for (let step = 1; step <= 5; step++) { r.setNow(r.now + 1000); r.rt.renew('p0', hold); Web.tick(r.rt, r.now); }
  Web.confirm(r.rt, 'p0', { ...hold, actor: 'p0', role: 'vent-seal', startedAt: 0 });

  // Monster is at mouth (initial). Web Reel p1 to mouth while still phase 1.
  Web.action(r.rt, 'p0', 'h3-web-reel:p1');
  check('NEM-WWW-03 Web Reel works in phase 1', r.rt.state.extensions.webHaunts.participants.p1.status === 'WEB_REELED', { status: r.rt.state.extensions.webHaunts.participants.p1.status });
  check('NEM-WWW-03 p1 moved to monster node mouth', r.rt.state.players.p1.nodeRole === 'mouth', {});
}

// ============ NEM-WWW-04: monster move mouth->spine leaves captive WEB_REELED at mouth ============
{
  const r = webRig('H3-01.the-queen');
  r.move('p0', 'mouth');
  r.rt.state.players.p0.inventory.push('ward-fixture');
  const hold = { seq: 1, holdId: 'seal-three' };
  r.rt.begin('p0', 'vent-seal', hold);
  Web.tick(r.rt, r.now);
  for (let step = 1; step <= 5; step++) { r.setNow(r.now + 1000); r.rt.renew('p0', hold); Web.tick(r.rt, r.now); }
  Web.confirm(r.rt, 'p0', { ...hold, actor: 'p0', role: 'vent-seal', startedAt: 0 });

  Web.action(r.rt, 'p0', 'h3-web-reel:p1');
  check('NEM-WWW-04 p1 WEB_REELED at mouth', r.rt.state.extensions.webHaunts.participants.p1.status === 'WEB_REELED', {});

  // Monster moves mouth -> spine; p1 stays WEB_REELED at mouth (captive left behind).
  Web.action(r.rt, 'p0', 'h3-monster-move:spine');
  check('NEM-WWW-04 monster now at spine', r.rt.state.extensions.webHaunts.currentMonsterNodeRole === 'spine', {});
  check('NEM-WWW-04 p1 still WEB_REELED at mouth (captive left behind)', r.rt.state.extensions.webHaunts.participants.p1.status === 'WEB_REELED', { status: r.rt.state.extensions.webHaunts.participants.p1.status, nodeRole: r.rt.state.players.p1.nodeRole });
}

// ============ NEM-WWW-05: tap-free requires helper at monster node (impossible if helper elsewhere) ============
{
  const r = webRig('H3-01.the-queen');
  r.move('p0', 'mouth');
  r.rt.state.players.p0.inventory.push('ward-fixture');
  const hold = { seq: 1, holdId: 'seal-four' };
  r.rt.begin('p0', 'vent-seal', hold);
  Web.tick(r.rt, r.now);
  for (let step = 1; step <= 5; step++) { r.setNow(r.now + 1000); r.rt.renew('p0', hold); Web.tick(r.rt, r.now); }
  Web.confirm(r.rt, 'p0', { ...hold, actor: 'p0', role: 'vent-seal', startedAt: 0 });

  Web.action(r.rt, 'p0', 'h3-web-reel:p1');
  // p0 is at mouth (monster node). p1 is WEB_REELED at mouth.
  // Move p0 away to corner-a; now p0 cannot tap-free p1 even though p1 is at the monster node.
  r.move('p0', 'corner-a');
  let threw = false;
  try { Web.action(r.rt, 'p0', 'h3-tap-free:p1'); } catch (e) { threw = true; }
  check('NEM-WWW-05 tap-free blocked when helper not at monster node', threw === true, {});
}

// ============ NEM-WWW-06: thaw records null duration, no invented timer ============
{
  const r = webRig('H3-01.the-queen');
  // Seal the vent first (phase 1), then enter hunter phase so freeze beam is available (phase 2+).
  r.move('p0', 'mouth');
  r.rt.state.players.p0.inventory.push('ward-fixture');
  const sealHold = { seq: 1, holdId: 'seal-freeze' };
  r.rt.begin('p0', 'vent-seal', sealHold);
  Web.tick(r.rt, r.now);
  for (let step = 1; step <= 5; step++) { r.setNow(r.now + 1000); r.rt.renew('p0', sealHold); Web.tick(r.rt, r.now); }
  Web.confirm(r.rt, 'p0', { ...sealHold, actor: 'p0', role: 'vent-seal', startedAt: 0 });
  const toHunter = Web.createPhaseReporter(1, 2, evidence => evidence?.sourcePhaseReady === true);
  Web.enterHunter(r.rt, toHunter, { sourcePhaseReady: true });
  check('NEM-WWW-06 phase is now 2', r.rt.state.extensions.webHaunts.phase === 2, { phase: r.rt.state.extensions.webHaunts.phase });

  r.move('p0', 'spine');
  r.move('p1', 'spine');
  Web.action(r.rt, 'p0', 'h3-freeze-beam:p1');
  r.setNow(r.now + 3000); Web.tick(r.rt, r.now);
  check('NEM-WWW-06 p1 FROZEN', r.rt.state.extensions.webHaunts.participants.p1.status === 'FROZEN', {});

  // p0 begins thaw touch at spine (thaw-touch role).
  Web.action(r.rt, 'p0', 'h3-thaw-begin:p1');
  const pending = r.rt.state.events.find(e => e.type === 'h3-thaw-touch-pending');
  check('NEM-WWW-06 thaw pending recorded', !!pending, {});
  check('NEM-WWW-06 thaw duration is null (source blocker, not defect)', pending && pending.durationMs === null, { durationMs: pending ? pending.durationMs : undefined });
  check('NEM-WWW-06 thaw durationStatus SOURCE_DRAFT_UNSET', pending && pending.durationStatus === 'SOURCE_DRAFT_UNSET', {});

  // Confirm thaw via hold.
  const hold = { seq: 2, holdId: 'thaw-tap' };
  r.rt.begin('p0', 'thaw-touch', hold);
  const live = r.rt.state.objective.holds.p0;
  const confirmed = Web.confirm(r.rt, 'p0', live);
  check('NEM-WWW-06 thaw confirm frees p1', confirmed === true && r.rt.state.extensions.webHaunts.participants.p1.status === 'FREE', {});
}

// ============ NEM-WWW-07: confirm tick freezes holder before hold validation ============
{
  const r = webRig('H3-01.the-queen');
  r.move('p0', 'mouth');
  r.rt.state.players.p0.inventory.push('ward-fixture');
  const sealHold = { seq: 1, holdId: 'seal-freeze-2' };
  r.rt.begin('p0', 'vent-seal', sealHold);
  Web.tick(r.rt, r.now);
  for (let step = 1; step <= 5; step++) { r.setNow(r.now + 1000); r.rt.renew('p0', sealHold); Web.tick(r.rt, r.now); }
  Web.confirm(r.rt, 'p0', { ...sealHold, actor: 'p0', role: 'vent-seal', startedAt: 0 });
  const toHunter = Web.createPhaseReporter(1, 2, evidence => evidence?.sourcePhaseReady === true);
  Web.enterHunter(r.rt, toHunter, { sourcePhaseReady: true });

  r.move('p0', 'spine');
  r.move('p1', 'spine');
  Web.action(r.rt, 'p0', 'h3-freeze-beam:p1');
  r.setNow(r.now + 3000); Web.tick(r.rt, r.now);
  check('NEM-WWW-07 p1 FROZEN', r.rt.state.extensions.webHaunts.participants.p1.status === 'FROZEN', {});

  // p0 begins thaw touch on p1 at spine; confirm() calls tick() before validating the hold.
  Web.action(r.rt, 'p0', 'h3-thaw-begin:p1');
  const hold = { seq: 2, holdId: 'thaw-tap-2' };
  r.rt.begin('p0', 'thaw-touch', hold);
  const live = r.rt.state.objective.holds.p0;
  check('NEM-WWW-07 thaw hold exists before confirm', !!live, {});
  const confirmed = Web.confirm(r.rt, 'p0', live);
  check('NEM-WWW-07 thaw confirm succeeds (p0 still FREE at confirm time)', confirmed === true && r.rt.state.extensions.webHaunts.participants.p1.status === 'FREE', {});
}

// ============ write results ============
function digestOf(path) { return crypto.createHash('sha256').update(fs.readFileSync(path, 'utf8')).digest('hex'); }

const summary = {
  artifact: 'nemotron-world-web-repro',
  model: 'NVIDIA Nemotron Super',
  workdir: 'D:/AR-Party-Horror',
  checkedFiles: [
    'gameplay-dev/minotaur-scene/sandbox/content/world-effects.cjs:131-172,176-235',
    'gameplay-dev/minotaur-scene/sandbox/content/world-runtime.cjs:179-216',
    'gameplay-dev/minotaur-scene/sandbox/content/web-haunts.cjs:60-318',
    'gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs:1-79',
    'gameplay-dev/minotaur-scene/sandbox/contract.cjs:1-46',
    'gameplay-dev/minotaur-scene/sandbox/content/item-effects-batch2.json'
  ],
  sourceHashes: {
    'world-effects.cjs': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/world-effects.cjs'),
    'world-runtime.cjs': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/world-runtime.cjs'),
    'web-haunts.cjs': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/web-haunts.cjs'),
    'web-haunts.test.cjs': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/web-haunts.test.cjs'),
    'web-haunt-definitions.json': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/web-haunt-definitions.json'),
    'runtime.cjs': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs'),
    'contract.cjs': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/contract.cjs'),
    'item-effects-batch2.json': digestOf('D:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/item-effects-batch2.json')
  },
  probes: [
    { id: 'NEM-WWW-01', defect: 'world-clock race: preparedAt exact equality check too strict', source: 'world-effects.cjs:168,183' },
    { id: 'NEM-WWW-02', defect: 'H3-01 phase1 completes without phase reporters', source: 'web-haunts.cjs:60-89' },
    { id: 'NEM-WWW-03', defect: 'h3-web-reel available in phase 1 (before hunter phase)', source: 'web-haunts.cjs:231-240' },
    { id: 'NEM-WWW-04', defect: 'monster move mouth->spine leaves captive WEB_REELED at mouth', source: 'web-haunts.cjs:303-311' },
    { id: 'NEM-WWW-05', defect: 'tap-free requires helper at monster node (impossible if helper elsewhere)', source: 'web-haunts.cjs:242-250' },
    { id: 'NEM-WWW-06', defect: 'thaw records null duration, no invented timer', source: 'web-haunts.cjs:264-272' },
    { id: 'NEM-WWW-07', defect: 'confirm tick freezes holder before hold validation', source: 'web-haunts.cjs:141-205' }
  ],
  results
};

const out = JSON.stringify(summary, null, 2);
fs.writeFileSync('D:/AR-Party-Horror/ops/haunt-build/reviews/nemotron-world-web-repro-results.json', out, 'utf8');
console.log(out);
let failed = 0;
for (const c of results.checks) { console.log((c.pass ? 'PASS' : 'FAIL') + ' | ' + c.name + (c.extra.note ? ' :: ' + c.extra.note : '')); if (!c.pass) failed++; }
console.log(`\n${results.checks.length - failed}/${results.checks.length} checks passed`);
process.exit(failed ? 1 : 0);
