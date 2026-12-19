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
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `tw-${++serial}` });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  const cmd = (actor, type, payload = {}, commandId = `cmd-${++serial}`) =>
    rt.command({ actor, generation: rt.state.generation, commandId, type, payload });
  const start = () => rt.start(ids[0], scenarioId);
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
  return { rt, ids, start, cmd, move, give, setNow: v => { now = v; }, get now() { return now; } };
}

test('D06 St. Christopher Medal speeds eligible individual channels with a 50% cap', () => {
  const r = rig();
  r.rt.choose('p1', 'profession-4');
  r.start();
  assert.equal(r.rt.individualHoldDuration('p1', 3000), 2700);
  const d06 = r.give('p1', 'D06');
  r.cmd('p1', 'use', { itemId: d06, target: 'self' });
  assert.equal(r.rt.individualHoldDuration('p1', 3000), 1500, 'capped at 50% even with Locksmith');
  r.setNow(16000);
  r.rt.tick();
  assert.equal(r.rt.individualHoldDuration('p1', 3000), 2700);
});

test('D10 Communion Wafer and D22 Prayer Rug consecrate nodes, block ghosts, emit light, and pulse Sanity', () => {
  for (const typeId of ['D10', 'D22']) {
    const r = rig();
    r.start();
    const id = r.give('p1', typeId);
    r.move('p1', 'hall');
    r.cmd('p1', 'use', { itemId: id, target: 'anchor:hall' });
    assert.ok(r.rt.snapshot('p1').players.p1.world.litAnchors.includes('hall'), typeId);
    r.rt.state.monsters['dev-haunt'].species = 'ghost';
    r.rt.state.monsters['dev-haunt'].nodeRole = 'hall-fork';
    assert.equal(World.crossMonster(r.rt, 'dev-haunt', 'hall', 'hall').reason, 'tactical-ward', typeId);
    r.cmd('p1', 'damage', { kind: 'sanity', amount: 20 });
    r.setNow(11000);
    r.rt.tick();
    assert.equal(r.rt.state.players.p1.sanity, 80, typeId);
  }
});

test('D31 Kara Bracelet blocks one physical hit or one curse grab', () => {
  const r = rig();
  r.start();
  const d31 = r.give('p1', 'D31');
  r.cmd('p1', 'use', { itemId: d31, target: 'self' });
  assert.throws(() => r.cmd('p1', 'use', { itemId: d31, target: 'self' }), /cooling down/);
  r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(r.rt.state.players.p1.health, 100);
  r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(r.rt.state.players.p1.health, 80);

  r.setNow(21000);
  r.cmd('p1', 'use', { itemId: d31, target: 'self' });
  const curse = World.stimulus(r.rt, 'p1', 'apply-status', { subjectType: 'player', subjectId: 'p1', type: 'curse' });
  assert.equal(curse.applied, false);
  assert.equal(curse.reason, 'kara-bracelet');
});

test('D61 Mezuzah blocks demon/golem at tribute-door and D102 Ice Wall blocks all species', () => {
  const r = rig();
  r.start();
  const d61 = r.give('p1', 'D61');
  assert.throws(() => r.cmd('p1', 'use', { itemId: d61, target: 'anchor:hall' }), /tribute-door/);
  r.move('p1', 'tribute-door');
  r.cmd('p1', 'use', { itemId: d61, target: 'anchor:tribute-door' });
  const adj = layouts[0].graph.edges.map(([a, b]) => (a === 'tribute-door' ? b : b === 'tribute-door' ? a : null)).find(Boolean);
  r.rt.state.monsters['dev-haunt'].nodeRole = adj;
  r.rt.state.monsters['dev-haunt'].species = 'demon';
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', 'tribute-door', 'tribute-door').reason, 'tactical-ward');
  r.rt.state.monsters['dev-haunt'].species = 'ghost';
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', 'tribute-door', 'tribute-door').crossed, true);

  const i = rig();
  i.start();
  const d102 = i.give('p1', 'D102');
  i.move('p1', 'tribute-door');
  i.cmd('p1', 'use', { itemId: d102, target: 'anchor:tribute-door' });
  i.rt.state.monsters['dev-haunt'].nodeRole = adj;
  i.rt.state.monsters['dev-haunt'].species = 'ghost';
  assert.equal(World.crossMonster(i.rt, 'dev-haunt', 'tribute-door', 'tribute-door').reason, 'tactical-ward');
});

test('D68 Shofar Horn rallies and stuns monsters for 3s', () => {
  const r = rig();
  r.start();
  const d68 = r.give('p1', 'D68');
  const node = r.rt.state.players.p1.nodeRole;
  const mNode = r.rt.state.monsters['dev-haunt'].nodeRole;
  const adj = layouts[0].graph.edges.map(([a, b]) => (a === mNode ? b : b === mNode ? a : null)).find(Boolean);
  r.cmd('p1', 'use', { itemId: d68, target: `anchor:${node}` });
  assert.equal(r.rt.state.effects.suppressionUntil, 4000);
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).reason, 'tactical-ward');
  assert.ok(r.rt.state.events.some(e => e.type === 'shofar-rally'));
  r.setNow(4000);
  r.rt.tick();
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).crossed, true);
});

test('D82 Fu Talisman freezes normal 15s and boss 1s break-free; D275 Gleipnir binds 10s', () => {
  const r = rig();
  r.start();
  const d82 = r.give('p1', 'D82');
  const mNode = r.rt.state.monsters['dev-haunt'].nodeRole;
  const adj = layouts[0].graph.edges.map(([a, b]) => (a === mNode ? b : b === mNode ? a : null)).find(Boolean);
  r.rt.state.monsters['dev-haunt'].kind = 'normal';
  r.cmd('p1', 'use', { itemId: d82, target: 'monster:dev-haunt' });
  r.setNow(15999);
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).reason, 'tactical-ward');
  r.setNow(16000);
  r.rt.tick();
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).crossed, true);

  r.setNow(26000);
  r.rt.state.monsters['dev-haunt'].kind = 'boss';
  r.rt.state.monsters['dev-haunt'].nodeRole = mNode;
  r.cmd('p1', 'use', { itemId: d82, target: 'monster:dev-haunt' });
  r.setNow(26999);
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).reason, 'tactical-ward');
  r.setNow(27000);
  r.rt.tick();
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).crossed, true);

  const w = rig('H6-03.werewolf-restraint', 2);
  w.start();
  const d275 = w.give('p1', 'D275');
  w.cmd('p1', 'use', { itemId: d275, target: 'monster:dev-haunt' });
  assert.equal(w.rt.state.objective.silverStunUntil, 11000);
});

test('D215 Sleeping Bag hides player from target/track and blocks movement for 30s', () => {
  const r = rig();
  r.start();
  const d215 = r.give('p1', 'D215');
  r.rt.state.monsters['dev-haunt'].targetId = 'p1';
  r.cmd('p1', 'use', { itemId: d215, target: 'self' });
  assert.equal(World.canTarget(r.rt, 'dev-haunt', 'p1'), false);
  assert.equal(World.trackNode(r.rt, 'dev-haunt', 'p1'), null);
  assert.throws(() => r.cmd('p1', 'move', { nodeRole: 'hall-fork' }), /Sleeping Bag/);
  const tokens = new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]);
  const packed = Checkpoints.pack({ runtime: r.rt, tokens, opened: r.now });
  assert.doesNotThrow(() => Checkpoints.validate(packed));
  r.setNow(31000);
  r.rt.tick();
  assert.equal(World.canTarget(r.rt, 'dev-haunt', 'p1'), true);
});

test('124-instance fourteenth roster layout migrates cleanly on read without mutating disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tw-migrate-'));
  try {
    const room = layouts[0];
    const old = S.fixture(room);
    old.instances = old.instances.slice(0, 124);
    assert.equal(C.FOURTEENTH_ROSTER_INSTANCE_IDS.length, 124);
    assert.equal(C.itemTypes.length, 187);
    assert.equal(C.instanceIds.length, 214);
    fs.mkdirSync(path.join(dir, 'content'));
    const file = path.join(dir, 'content', `${room.roomId}.json`);
    const bytes = JSON.stringify(old);
    fs.writeFileSync(file, bytes);
    const migrated = S.readLayout(dir, room.roomId, room);
    assert.equal(migrated.instances.length, 214);
    assert.deepEqual(migrated.instances.slice(0, 124), old.instances);
    assert.equal(fs.readFileSync(file, 'utf8'), bytes);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('repel respects warded nodes and checkpoints reject null entries and tiny pulseMs', () => {
  const r = rig();
  r.start();
  // Ward every neighbor of mouth (only spine) with D102? D102 is tribute-door only; use D223 or D10 safeNode at spine!
  const d10 = r.give('p1', 'D10');
  r.move('p1', 'spine');
  r.cmd('p1', 'use', { itemId: d10, target: 'anchor:spine' });
  r.rt.state.monsters['dev-haunt'].species = 'ghost';
  r.rt.state.monsters['dev-haunt'].nodeRole = 'mouth';
  const d273 = r.give('p1', 'D273');
  r.cmd('p1', 'use', { itemId: d273, target: 'monster:dev-haunt' });
  assert.equal(r.rt.state.monsters['dev-haunt'].nodeRole, 'mouth', 'repel must not push ghost into warded spine');

  const tokens = new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]);
  const packed = Checkpoints.pack({ runtime: r.rt, tokens, opened: r.now });
  const badPulse = JSON.parse(JSON.stringify(packed));
  badPulse.state.tacticalWardItems.safeNodes[0].pulseMs = 1;
  assert.throws(() => Checkpoints.validate(badPulse), /pulse/i);
  const badShield = JSON.parse(JSON.stringify(packed));
  badShield.state.tacticalWardItems.karaShields.push(null);
  assert.throws(() => Checkpoints.validate(badShield), /tactical ward/i);
});
