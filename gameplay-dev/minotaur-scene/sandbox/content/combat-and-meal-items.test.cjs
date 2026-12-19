'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const World = require('./world-runtime.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const { ContentRuntime } = require('./runtime.cjs');
const { layouts } = require('../contract.cjs');

function rig(scenarioId = 'H6-02.light-ritual', count = 2, room = layouts[0]) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `cm-${++serial}` });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], scenarioId);
  const cmd = (actor, type, payload = {}, commandId = `cmd-${++serial}`) =>
    rt.command({ actor, generation: rt.state.generation, commandId, type, payload });
  const move = (actor, to) => {
    const q = [[rt.state.players[actor].nodeRole, []]], seen = new Set();
    while (q.length) {
      const [at, steps] = q.shift();
      if (at === to) { steps.forEach(nodeRole => cmd(actor, 'move', { nodeRole })); return; }
      seen.add(at);
      for (const [a, b] of room.graph.edges) {
        const next = a === at ? b : b === at ? a : null;
        if (next && !seen.has(next)) q.push([next, [...steps, next]]);
      }
    }
    throw Error(`No route to ${to}`);
  };
  const give = (actor, typeId) => {
    const id = `r2-${typeId.toLowerCase()}-01`;
    move(actor, rt.state.items[id].nodeRole);
    cmd(actor, 'acquire', { itemId: id });
    return id;
  };
  return { rt, ids, cmd, move, give, setNow: v => { now = v; }, get now() { return now; } };
}

test('D27 Date of Breaking Fast and D37 Langar Bowl enforce gathering and calm rules', () => {
  const r = rig('H6-02.light-ritual', 2);
  const d27 = r.give('p1', 'D27');
  r.move('p1', 'hall');
  r.move('p2', 'mouth');
  assert.throws(() => r.cmd('p1', 'use', { itemId: d27, target: 'anchor-group' }), /at least two/);
  r.move('p2', 'hall');
  r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  r.cmd('p1', 'damage', { kind: 'sanity', amount: 20 });
  r.cmd('p2', 'damage', { kind: 'health', amount: 20 });
  r.cmd('p2', 'damage', { kind: 'sanity', amount: 20 });
  r.cmd('p1', 'use', { itemId: d27, target: 'anchor-group' });
  assert.equal(r.rt.state.players.p1.health, 90);
  assert.equal(r.rt.state.players.p1.sanity, 90);
  assert.equal(r.rt.state.players.p2.health, 90);
  assert.equal(r.rt.state.players.p2.sanity, 90);

  const l = rig('H6-02.light-ritual', 3);
  const d37 = l.give('p1', 'D37');
  l.move('p1', 'hall');
  l.move('p2', 'hall');
  l.move('p3', 'mouth');
  assert.throws(() => l.cmd('p1', 'use', { itemId: d37, target: 'anchor-group' }), /all living/);
  l.move('p3', 'hall');
  l.rt.state.players.p2.movementMode = 'running';
  assert.throws(() => l.cmd('p1', 'use', { itemId: d37, target: 'anchor-group' }), /calmly/);
  l.rt.state.players.p2.movementMode = 'standing';
  l.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  l.cmd('p1', 'damage', { kind: 'sanity', amount: 20 });
  l.cmd('p1', 'use', { itemId: d37, target: 'anchor-group' });
  assert.equal(l.rt.state.players.p1.health, 100);
  assert.equal(l.rt.state.players.p1.sanity, 100);
});

test('D156 Underground Bunker Key and D260 Lullaby block monster targeting/crossing and restore Sanity', () => {
  const r = rig('H6-02.light-ritual', 2);
  const d156 = r.give('p1', 'D156');
  r.cmd('p1', 'damage', { kind: 'sanity', amount: 20 });
  r.cmd('p2', 'damage', { kind: 'sanity', amount: 20 });
  r.cmd('p1', 'use', { itemId: d156, target: 'room' });
  assert.equal(r.rt.state.players.p1.sanity, 75);
  assert.equal(r.rt.state.players.p2.sanity, 90);
  assert.equal(World.canTarget(r.rt, 'dev-haunt', 'p1'), false);
  const mNode = r.rt.state.monsters['dev-haunt'].nodeRole;
  const adj = layouts[0].graph.edges.map(([a, b]) => (a === mNode ? b : b === mNode ? a : null)).find(Boolean);
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).reason, 'combat-meal-ward');
  assert.equal(r.rt.snapshot('p1').players.p1.world.bunkerActive, true);
  r.setNow(31000);
  r.rt.tick();
  assert.equal(World.canTarget(r.rt, 'dev-haunt', 'p1'), true);

  const l = rig('H6-02.light-ritual', 2);
  const d260 = l.give('p1', 'D260');
  l.cmd('p1', 'use', { itemId: d260, target: 'room' });
  assert.equal(World.canTarget(l.rt, 'dev-haunt', 'p1'), false);
  assert.equal(World.crossMonster(l.rt, 'dev-haunt', adj, adj).reason, 'combat-meal-ward');
  l.setNow(11000);
  l.rt.tick();
  assert.equal(World.canTarget(l.rt, 'dev-haunt', 'p1'), true);
});

test('D12, D201, D224, D251 strike boss and D20 stuns for 2s', () => {
  for (const typeId of ['D12', 'D201', 'D224', 'D251']) {
    const r = rig('H6-02.light-ritual', 2);
    const id = r.give('p1', typeId);
    r.cmd('p1', 'use', { itemId: id, target: 'boss' });
    assert.equal(r.rt.state.effects.damageWindow.at(-1).damage, 20, typeId);
  }
  const d = rig('H6-02.light-ritual', 2);
  const d20 = d.give('p1', 'D20');
  d.cmd('p1', 'use', { itemId: d20, target: 'boss' });
  assert.equal(d.rt.state.effects.damageWindow.at(-1).damage, 25);
  assert.equal(d.rt.state.effects.suppressionUntil, 3000);
});

test('D15 Trishul pins monster 3s; D273 Wolfsbane and D274 Helios repel monster (D274 lights anchor 10s)', () => {
  const r = rig('H6-02.light-ritual', 2);
  const d15 = r.give('p1', 'D15');
  const mNode = r.rt.state.monsters['dev-haunt'].nodeRole;
  const adj = layouts[0].graph.edges.map(([a, b]) => (a === mNode ? b : b === mNode ? a : null)).find(Boolean);
  r.cmd('p1', 'use', { itemId: d15, target: 'monster:dev-haunt' });
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).reason, 'combat-meal-ward');
  r.setNow(4000);
  r.rt.tick();
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).crossed, true);

  const w = rig('H6-02.light-ritual', 2);
  const d273 = w.give('p1', 'D273');
  w.rt.state.monsters['dev-haunt'].nodeRole = w.rt.state.players.p1.nodeRole;
  const beforeNode = w.rt.state.monsters['dev-haunt'].nodeRole;
  w.cmd('p1', 'use', { itemId: d273, target: 'monster:dev-haunt' });
  assert.notEqual(w.rt.state.monsters['dev-haunt'].nodeRole, beforeNode);

  const h = rig('H6-02.light-ritual', 2);
  const d274 = h.give('p1', 'D274');
  const pNode = h.rt.state.players.p1.nodeRole;
  h.rt.state.monsters['dev-haunt'].nodeRole = pNode;
  h.cmd('p1', 'use', { itemId: d274, target: 'monster:dev-haunt' });
  assert.notEqual(h.rt.state.monsters['dev-haunt'].nodeRole, pNode);
  assert.ok(h.rt.snapshot('p1').players.p1.world.litAnchors.includes(pNode));
  h.setNow(11000);
  h.rt.tick();
  assert.equal(h.rt.snapshot('p1').players.p1.world.litAnchors.includes(pNode), false);
});

test('D272 Silver Bullet feeds H6-03 restraint stun and D286 Athena Shuttle cuts H7-03 anchor webs', () => {
  const w = rig('H6-03.werewolf-restraint', 2);
  const d272 = w.give('p1', 'D272');
  w.cmd('p1', 'use', { itemId: d272, target: 'boss' });
  assert.equal(w.rt.state.objective.silverStunUntil, 11000);
  assert.equal(w.rt.state.effects.suppressionUntil, 11000);

  const g = rig('H7-03.guardian-wakes', 2);
  const d286 = g.give('p1', 'D286');
  g.move('p1', 'hall-fork');
  g.cmd('p1', 'use', { itemId: d286, target: 'anchor:hall-fork' });
  assert.deepEqual(g.rt.state.objective.websCut, ['web-1']);

  const tokens = new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]);
  const packed = Checkpoints.pack({ runtime: w.rt, tokens, opened: w.now });
  assert.doesNotThrow(() => Checkpoints.validate(packed));
});

test('110-instance thirteenth roster layout migrates cleanly on read without mutating disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-migrate-'));
  try {
    const room = layouts[0];
    const old = S.fixture(room);
    old.instances = old.instances.slice(0, 110);
    assert.equal(C.THIRTEENTH_ROSTER_INSTANCE_IDS.length, 110);
    fs.mkdirSync(path.join(dir, 'content'));
    const file = path.join(dir, 'content', `${room.roomId}.json`);
    const bytes = JSON.stringify(old);
    fs.writeFileSync(file, bytes);
    const migrated = S.readLayout(dir, room.roomId, room);
    assert.equal(migrated.instances.length, C.instanceIds.length);
    assert.deepEqual(migrated.instances.slice(0, 110), old.instances);
    assert.equal(fs.readFileSync(file, 'utf8'), bytes);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('D286 Athena Shuttle frees a WEB_REELED teammate in H3-01 and clears web timestamps', () => {
  const q = rig('H3-01.the-queen', 3);
  const d286 = q.give('p1', 'D286');
  q.move('p1', 'hall');
  q.move('p2', 'hall');
  const part = q.rt.state.extensions.webHaunts.participants.p2;
  part.status = 'WEB_REELED';
  part.webReeledAt = q.now;
  part.webReeledFrom = 'mouth';
  part.frozenAt = q.now;
  q.cmd('p1', 'use', { itemId: d286, target: 'anchor:hall' });
  assert.equal(part.status, 'FREE');
  assert.equal(part.webReeledAt, undefined);
  assert.equal(part.webReeledFrom, undefined);
  assert.equal(part.frozenAt, undefined);
});
