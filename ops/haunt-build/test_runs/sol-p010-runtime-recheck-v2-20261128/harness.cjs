'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const ROOT = 'C:/AR-Party-Horror';
const dir = path.join(ROOT, 'gameplay-dev/minotaur-scene/sandbox/content');
const { ContentRuntime } = require(path.join(dir, 'runtime.cjs'));
const C = require(path.join(dir, 'catalog.cjs'));
const P = require(path.join(dir, 'progression.cjs'));
const S = require(path.join(dir, 'storage.cjs'));
const Faith = require(path.join(dir, 'profession-faith-leader-runtime.cjs'));
const Module = require(path.join(dir, 'profession-faith-leader.cjs'));
const Checkpoint = require(path.join(dir, 'session-checkpoints.cjs'));
const Room = require(path.join(dir, '../contract.cjs'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'ops/haunt-build/test_runs/p010-root-repair-20261128/recheck-candidate-v2.json')));
const hashes = () => Object.fromEntries(Object.keys(manifest.files).map(file => [file, crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex')]));
assert.deepEqual(hashes(), manifest.files, 'candidate must match frozen manifest');
const row = fs.readFileSync(path.join(ROOT, 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md'), 'utf8').split(/\r?\n/)[1080];
assert.equal(crypto.createHash('sha256').update(row).digest('hex'), '73bf77df239d2fbfea5aff8e7aacf4df99920006356dd4f676f34efb941bb7ae');
console.log(JSON.stringify({ kind: 'frozen-candidate', hashes: hashes(), sourceRow: row }));
const results = [];
function probe(name, fn) {
  try { const evidence = fn(); results.push({ name, status: 'observed', evidence }); }
  catch (e) { results.push({ name, status: 'probe-error', error: e.stack }); process.exitCode = 1; }
  console.log(JSON.stringify(results.at(-1)));
}
function error(fn) { try { fn(); return null; } catch (e) { return e.message; } }
function rig(tier = 1, room = Room.layouts[0]) {
  let at = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => at });
  for (const id of ['a', 'b', 'c']) rt.join(id);
  const cmd = (type, payload = {}, commandId = `cmd-${++serial}`, actor = 'a') => ({ actor, commandId, generation: rt.state.generation, type, payload });
  const send = (type, payload, id, actor) => rt.command(cmd(type, payload, id, actor));
  // Catalog selection/profile-level use real commands. Unpublished tiers use
  // the real progression primitive and an explicit selected-tier fixture,
  // matching the bounded candidate tests; UI/tier publication is out of scope.
  send('class', { classId: 'profession-91' });
  send('profile-level', { level: 10 });
  for (let n = 2; n <= tier; n++) rt.state.players.a.progression = P.unlockTier(rt.state.players.a.progression, 'profession-91', n);
  send('start', { scenarioId: rt.state.scenarioId });
  rt.state.players.a.professionTier = tier;
  rt.state.players.b.sanity = 40;
  const h = { holdId: 'hold-1', seq: 1 };
  const begin = (target = 'b', hold = h, id = 'begin') => send('begin', { role: `pastoral-care:${target}`, ...hold }, id);
  const advance = end => { while (at < end) { at = Math.min(end, at + 1000); send('renew', h); } };
  return { rt, cmd, send, begin, advance, h, set: value => { at = value; }, get now() { return at; },
    complete() { begin(); advance(4000); send('confirm', h, 'paid'); },
    entry() { return { runtime: rt, opened: 1000, tokens: new Map(['a', 'b', 'c'].map((actor, i) => [String(i + 1).repeat(48), { actor, epoch: 1, lastSeen: at }])) }; } };
}
assert.equal(C.professions.some(p => p.id === 'profession-91'), false);
const fixture = { ...P.DATA.professions.find(p => p.id === 'profession-91'), availableTiers: [1, 2, 3] };
C.professions.push(fixture);
module.exports={fs,path,crypto,assert,ROOT,dir,C,P,S,Faith,Module,Checkpoint,Room,manifest,hashes,results,probe,error,rig,fixture};

