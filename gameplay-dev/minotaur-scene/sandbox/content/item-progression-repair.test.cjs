'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { createRequire } = require('node:module');
const { ContentRuntime } = require('./runtime.cjs'), Storage = require('./storage.cjs');
const { layouts } = require('../contract.cjs');

function runtime() {
  const room = layouts[0];
  const rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => 0, id: () => 'integration' });
  rt.join('a'); rt.join('b'); rt.choose('a', 'profession-62'); rt.start('a');
  rt.state.players.a.professionTier = 3;
  const item = Object.values(rt.state.items).find(i => i.typeId === 'D228');
  rt.state.players.a.nodeRole = item.nodeRole; rt.acquire('a', item.id);
  rt.state.players.b.nodeRole = rt.state.players.a.nodeRole;
  rt.state.players.b.health = 40; rt.state.players.b.sanity = 40;
  return { rt, item };
}

test('actual P62 T3 Hummus command applies health and sanity once on retry', () => {
  const { rt, item } = runtime();
  const command = { actor: 'a', commandId: 'gift', generation: rt.state.generation, type: 'use', payload: { itemId: item.id, target: 'player:b' } };
  rt.command(command); rt.command(command);
  assert.equal(rt.state.players.b.health, 80); assert.equal(rt.state.players.b.sanity, 60);
  assert.equal(item.uses, 1); assert.equal(rt.state.players.a.sanity, 90);
});

test('P62 health-only teammate gift reaches producer and consumer with a source-labeled injected item row', () => {
  // No currently playable teammate item has Health alone. Inject that one field in an
  // isolated module instance; the real runtime, P62 delegate, and effect code execute.
  const filename = path.join(__dirname, 'item-effects.cjs'), localRequire = createRequire(filename);
  const data = JSON.parse(fs.readFileSync(path.join(__dirname, 'item-effects-data.json'), 'utf8').replace(/^\uFEFF/, ''));
  data.items.find(row => row.id === 'D228').sanityDelta = 0;
  const injectedRequire = id => id === 'node:fs' ? { ...fs, readFileSync: () => JSON.stringify(data) } : localRequire(id);
  const module = { exports: {} };
  vm.runInThisContext(`(function(require,module,exports,__dirname){${fs.readFileSync(filename, 'utf8')}\n})`, { filename })(injectedRequire, module, module.exports, __dirname);
  const E = module.exports, { rt, item } = runtime();
  const plan = E.prepareItemEffect(rt, { actorId: 'a', itemId: item.id, target: 'player:b', definition: { id: 'D228' } });
  rt.state.players.a.sanity -= 10; E.applyItemEffect(rt, plan);
  assert.equal(rt.state.players.b.health, 80); assert.equal(rt.state.players.b.sanity, 50);
  assert.equal(rt.state.players.a.sanity, 90);
});

test('source rows and pending registry remain explicit', () => {
  const text = fs.readFileSync(path.resolve(__dirname, '../../../full-roster-20261121/Item Buff Table and Profession Passives.md'), 'utf8');
  assert.match(text, /every player at that anchor recovers \+20 Sanity/);
  assert.match(text, /teammate also recovers \+10 Sanity from the gift/);
  const P = require('./progression.cjs');
  const pending = P.DATA.professions.find(p => p.tiers.some(t => t.status === 'PENDING_DEPENDENCY'));
  assert.ok(pending); assert.equal(P.createProfileProgression({ ownedProfessionIds: [pending.id] }).ownedProfessionIds[0], pending.id);
});
