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
const Control = require('./monster-control-items.cjs');
const { ContentRuntime } = require('./runtime.cjs');
const { layouts } = require('../contract.cjs');

function rig(room = layouts[0]) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `mc-${++serial}` });
  rt.join('p1');
  rt.join('p2');
  rt.start('p1', 'H6-02.light-ritual');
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
  return { rt, cmd, move, setNow: v => { now = v; }, get now() { return now; } };
}

test('D213 and D227 are wired into ContentRuntime, World targeting/tracking/crossing, and private snapshots', () => {
  for (const room of layouts) {
    const r = rig(room);
    assert.ok(C.itemTypes.some(x => x.id === 'D213' && x.monsterControlEffect));
    assert.ok(C.itemTypes.some(x => x.id === 'D227' && x.monsterControlEffect));
    r.move('p1', r.rt.state.items['r2-d213-01'].nodeRole);
    r.cmd('p1', 'acquire', { itemId: 'r2-d213-01' });
    r.move('p1', r.rt.state.items['r2-d227-01'].nodeRole);
    r.cmd('p1', 'acquire', { itemId: 'r2-d227-01' });
    r.rt.state.monsters['dev-haunt'].targetId = 'p1';
    r.cmd('p1', 'use', { itemId: 'r2-d213-01', target: 'monster:dev-haunt' });
    assert.equal(World.canTarget(r.rt, 'dev-haunt', 'p1'), false);
    assert.equal(World.trackNode(r.rt, 'dev-haunt', 'p1'), null);
    assert.equal(World.canTarget(r.rt, 'dev-haunt', 'p2'), true);

    const viewP1 = r.rt.snapshot('p1');
    const viewP2 = r.rt.snapshot('p2');
    assert.equal(viewP1[Control.STORE_KEY], undefined);
    assert.equal(viewP1.players.p1.monsterControl.available, true);
    assert.equal(viewP1.players.p1.monsterControl.activeEffects.length, 1);
    assert.equal(viewP1.players.p2.monsterControl, undefined);
    assert.deepEqual(viewP2.players.p2.monsterControl.activeEffects, []);

    const mNode = r.rt.state.monsters['dev-haunt'].nodeRole;
    const adj = room.graph.edges.map(([a, b]) => (a === mNode ? b : b === mNode ? a : null)).find(Boolean);
    r.cmd('p1', 'use', { itemId: 'r2-d227-01', target: 'monster:dev-haunt' });
    assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).reason, 'monster-bound');

    const tokens = new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]);
    const packed = Checkpoints.pack({ runtime: r.rt, tokens, opened: r.now });
    const restored = Checkpoints.unpack(packed, { now: () => r.now });
    assert.equal(World.crossMonster(restored.runtime, 'dev-haunt', adj, adj).reason, 'monster-bound');

    r.setNow(11000);
    r.rt.tick();
    assert.equal(World.canTarget(r.rt, 'dev-haunt', 'p1'), true);
    assert.equal(World.crossMonster(r.rt, 'dev-haunt', adj, adj).crossed, true);
  }
});

test('108-instance twelfth roster room layout migrates cleanly on read without mutating disk', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i011-migrate-'));
  try {
    const room = layouts[0];
    const old = S.fixture(room);
    old.instances = old.instances.slice(0, 108);
    assert.equal(C.TWELFTH_ROSTER_INSTANCE_IDS.length, 108);
    fs.mkdirSync(path.join(dir, 'content'));
    const file = path.join(dir, 'content', `${room.roomId}.json`);
    const bytes = JSON.stringify(old);
    fs.writeFileSync(file, bytes);
    const migrated = S.readLayout(dir, room.roomId, room);
    assert.equal(migrated.instances.length, C.instanceIds.length);
    assert.deepEqual(migrated.instances.slice(0, 108), old.instances);
    assert.equal(fs.readFileSync(file, 'utf8'), bytes);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
