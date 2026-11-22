'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const I = require('./profession-information.cjs');
const C = require('./catalog.cjs');

const root = path.resolve(__dirname, '../../../..');
const sourcePath = path.join(root, 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md');
function rig() {
  let time = 1000;
  const roles = C.roles;
  const state = {
    id: 'haunt-A', lifecycle: 'RUNNING', roomId: 'room-alpha', roundKey: 'round-1',
    players: {
      waiter: { id: 'waiter', connected: true, health: 100, classId: 'profession-16', professionTier: 3, nodeRole: roles[0], inventory: [] },
      librarian: { id: 'librarian', connected: true, health: 100, classId: 'profession-25', professionTier: 3, nodeRole: roles[0], inventory: [] },
      cashier: { id: 'cashier', connected: true, health: 100, classId: 'profession-17', professionTier: 3, nodeRole: roles[0], inventory: [] },
      retail: { id: 'retail', connected: true, health: 100, classId: 'profession-26', professionTier: 1, nodeRole: roles[0], inventory: [] },
      bystander: { id: 'bystander', connected: true, health: 100, classId: 'profession-1', professionTier: 1, nodeRole: roles[0], inventory: [] }
    },
    items: {
      A: { id: 'A', typeId: 'D100', owner: null, found: false, nodeRole: roles[1], roomId: 'room-alpha' },
      B: { id: 'B', typeId: 'D101', owner: null, found: false, nodeRole: roles[1], roomId: 'room-alpha' },
      C: { id: 'C', typeId: 'D102', owner: 'waiter', found: true, nodeRole: roles[1], roomId: 'room-alpha' },
      D: { id: 'D', typeId: 'D103', owner: null, found: false, nodeRole: roles[2], roomId: 'room-beta' }
    },
    monsters: { ghost: { id: 'ghost', health: 37, nodeRole: roles[2] } }
  };
  const edges = roles.slice(0, -1).map((role, i) => [role, roles[i + 1]]);
  const rt = { state, room: { roomId: 'room-alpha', graph: { edges } }, now: () => time, event: (...args) => args };
  I.setup(rt);
  return { rt, advance(ms) { time += ms; }, setTime(value) { time = value; } };
}
function clone(value) { return JSON.parse(JSON.stringify(value)); }

test('Source records and exact section hashes remain attached to the four implemented professions', () => {
  const text = fs.readFileSync(sourcePath, 'utf8');
  const sections = [
    ['## 16. Waiter / Waitress', '9B86CC5A28BE3C23F709C9E4ACDBFA7723FEC9A2D05A49220877766B72ABA7F6'],
    ['## 17. Cashier', '0E645E10416745C28FCAAB931FD93C75A7A64D1A5FA8AC7B9E2BD7D01D615EFB'],
    ['## 25. Librarian', '7E8FE182072159CDE6442F93E903CA618715EF790F29C96E38814F5535AEEF29'],
    ['## 26. Retail Worker', '3ED9378CB055267F78F75D35274C1727F7B79BDDA3EB4FC13969263E066B3D44']
  ];
  for (const [heading, expectedHash] of sections) {
    const start = text.indexOf(heading);
    const nextHeading = text.slice(start + heading.length).search(/\n## \d+\. /);
    const end = nextHeading < 0 ? text.length : start + heading.length + nextHeading + 1;
    const section = text.slice(start, end);
    assert.ok(section.length > 0, heading);
    assert.equal(crypto.createHash('sha256').update(section).digest('hex').toUpperCase(), expectedHash, heading);
  }
});

test('class-neutral producers retain validated search/acquisition/ping history; P16 snapshot gates by tier and expiry', () => {
  const { rt, advance } = rig();
  I.recordSearchedRoom(rt, 'bystander', 'room-alpha');
  assert.deepEqual(rt.state.professionInformation.searchedRooms.bystander, ['room-alpha']);
  assert.deepEqual(I.snapshot(rt, 'bystander').searchedRooms, []);
  assert.throws(() => I.recordItemFound(rt, 'bystander', 'not-real'), /acquisition/i);
  rt.state.players.waiter.inventory.push('C');
  I.recordItemFound(rt, 'waiter', 'C');
  assert.deepEqual(I.snapshot(rt, 'waiter').foundItemAnchors, [{ itemId: 'C', anchorId: C.roles[1] }]);
  I.recordMonsterPing(rt, 'waiter', 'ghost', C.roles[2], 1000);
  assert.equal(I.snapshot(rt, 'waiter').monsterPings.length, 1);
  assert.deepEqual(I.snapshot(rt, 'bystander').monsterPings, []);
  advance(29999); assert.equal(I.snapshot(rt, 'waiter').monsterPings.length, 1);
  advance(1); assert.equal(I.snapshot(rt, 'waiter').monsterPings.length, 0);
  assert.equal(I.tick(rt), 1);
  assert.throws(() => I.recordMonsterPing(rt, 'waiter', 'missing', C.roles[0], rt.now()), /authoritative/i);
});

test('P25 T3 chooses nearest unfound by graph distance then stable ID, spends once per haunt independently', () => {
  const { rt } = rig();
  const result = I.nearestUnfoundItem(rt, 'librarian', 'haunt-A');
  assert.deepEqual(result.result, { roomId: 'room-alpha', nodeRole: C.roles[1] });
  assert.equal(rt.state.professionInformation.uses['librarian:profession-25-item-hint:haunt-A'], 1);
  assert.throws(() => I.nearestUnfoundItem(rt, 'librarian', 'haunt-A'), /already used/i);
  assert.deepEqual(I.snapshot(rt, 'librarian').uses.unfoundHint, { used: 1, limit: 1, hauntId: 'haunt-A' });
  rt.state.id = 'haunt-B';
  I.nearestUnfoundItem(rt, 'librarian', 'haunt-B');
  assert.equal(rt.state.professionInformation.uses['librarian:profession-25-item-hint:haunt-B'], 1);
});

test('P25 invalid tier, missing item, and STOP reject before changing uses or private result', () => {
  const { rt } = rig(), before = clone(rt.state.professionInformation);
  assert.throws(() => I.nearestUnfoundItem(rt, 'bystander', 'haunt-A'), /profession tier/i);
  rt.state.items = {};
  assert.throws(() => I.nearestUnfoundItem(rt, 'librarian', 'haunt-A'), /no unfound/i);
  assert.deepEqual(rt.state.professionInformation, before);
  rt.state.lifecycle = 'STOP';
  assert.throws(() => I.nearestUnfoundItem(rt, 'librarian', 'haunt-A'), /running/i);
  const snapshotBefore = JSON.stringify(rt.state.professionInformation);
  assert.deepEqual(I.snapshot(rt, 'librarian').searchedRooms, []);
  assert.equal(JSON.stringify(rt.state.professionInformation), snapshotBefore);
});

test('P17 exact current Health scan is one per haunt and requires finite authoritative Health', () => {
  const { rt } = rig();
  assert.deepEqual(I.scanMonsterHealth(rt, 'cashier', 'ghost', 'haunt-A').result, { monsterId: 'ghost', health: 37 });
  assert.throws(() => I.scanMonsterHealth(rt, 'cashier', 'ghost', 'haunt-A'), /already used/i);
  rt.state.id = 'haunt-B';
  rt.state.monsters.ghost.health = NaN;
  const before = clone(rt.state.professionInformation);
  assert.throws(() => I.scanMonsterHealth(rt, 'cashier', 'ghost', 'haunt-B'), /finite current Health/i);
  assert.deepEqual(rt.state.professionInformation, before);
});

test('P26 requested tier is authenticated; room-only, mapped anchor-type, and every-other-item scopes are exact', () => {
  const { rt } = rig();
  const before = clone(rt.state.professionInformation);
  assert.throws(() => I.retailHint(rt, 'retail', 2, { roundKey: 'round-1' }), /does not match/i);
  assert.deepEqual(rt.state.professionInformation, before);
  const roomOnly = I.retailHint(rt, 'retail', 1, { roundKey: 'round-1' });
  assert.deepEqual(roomOnly.result, { roomId: 'room-alpha' });
  assert.throws(() => I.retailHint(rt, 'retail', 1, { roundKey: 'round-1' }), /limit/i);
  rt.state.players.retail.professionTier = 2;
  assert.throws(() => I.retailHint(rt, 'retail', 2, { roundKey: 'round-1' }), /mapping/i);
  const t2 = I.retailHint(rt, 'retail', 2, { roundKey: 'round-1', anchorTypes: { [C.roles[1]]: 'mirror' } });
  assert.deepEqual(t2.result, { roomId: 'room-alpha', anchorType: 'mirror' });
  rt.state.players.retail.professionTier = 3;
  const t3 = I.retailHint(rt, 'retail', 3, { roundKey: 'round-1', anchorTypes: { [C.roles[1]]: 'mirror' } });
  assert.deepEqual(t3.result, { roomId: 'room-alpha', anchorType: 'mirror', otherItems: [{ itemId: 'B', typeId: 'D101' }, { itemId: 'C', typeId: 'D102' }] });
  assert.throws(() => I.retailHint(rt, 'retail', 3, { roundKey: 'round-1', anchorTypes: { [C.roles[1]]: 'mirror' } }), /limit/i);
  assert.deepEqual(I.snapshot(rt, 'retail').uses.retailHint, { used: 3, limit: 3, roundKey: 'round-1' });
  rt.state.extensions = { campaign: { roundKey: 'round-2' } };
  I.retailHint(rt, 'retail', 3, { roundKey: 'round-2', anchorTypes: { [C.roles[1]]: 'mirror' } });
  assert.deepEqual(I.snapshot(rt, 'retail').uses.retailHint, { used: 1, limit: 3, roundKey: 'round-2' });
});

test('P26 only unclaimed means owner null; stale round and disconnected actor reject without spend', () => {
  const { rt } = rig();
  rt.state.items = { owned: { id: 'owned', typeId: 'D100', owner: 'bystander', found: true, nodeRole: C.roles[0], roomId: 'room-alpha' } };
  const before = clone(rt.state.professionInformation);
  assert.throws(() => I.retailHint(rt, 'retail', 1, { roundKey: 'round-0' }), /roundKey/i);
  assert.throws(() => I.retailHint(rt, 'retail', 1, { roundKey: 'round-1' }), /no unclaimed/i);
  assert.deepEqual(rt.state.professionInformation, before);
  rt.state.items.A = { id: 'A', typeId: 'D100', owner: null, found: false, nodeRole: C.roles[1], roomId: 'room-alpha' };
  rt.state.players.retail.connected = false;
  assert.throws(() => I.retailHint(rt, 'retail', 1, { roundKey: 'round-1' }), /connected/i);
  assert.deepEqual(rt.state.professionInformation, before);
});

test('P26 null campaign round authority fails closed instead of falling back to an older DEV key', () => {
  const { rt } = rig();
  rt.state.extensions = { campaign: { roundKey: null } };
  const before = clone(rt.state.professionInformation);
  assert.throws(() => I.retailHint(rt, 'retail', 1, { roundKey: 'round-1' }), /roundKey/i);
  assert.deepEqual(rt.state.professionInformation, before);
  assert.deepEqual(I.snapshot(rt, 'retail').uses.retailHint, { used: 0, limit: 0, roundKey: null });
  assert.deepEqual(rt.state.professionInformation, before);
  delete rt.state.extensions;
  assert.deepEqual(I.snapshot(rt, 'retail').uses.retailHint, { used: 0, limit: 1, roundKey: 'round-1' });
});

test('producer history, counters, and private results survive JSON save/restore; reset clears them', () => {
  const { rt } = rig();
  I.recordSearchedRoom(rt, 'waiter', 'room-alpha');
  I.recordMonsterPing(rt, 'waiter', 'ghost', C.roles[2], 1000);
  I.nearestUnfoundItem(rt, 'librarian', 'haunt-A');
  const restored = JSON.parse(JSON.stringify(rt.state.professionInformation));
  assert.equal(I.validateState(restored), true);
  rt.state.professionInformation = restored;
  assert.deepEqual(I.snapshot(rt, 'librarian').lastResult.result, { roomId: 'room-alpha', nodeRole: C.roles[1] });
  assert.throws(() => I.nearestUnfoundItem(rt, 'librarian', 'haunt-A'), /already used/i);
  I.reset(rt);
  assert.deepEqual(rt.state.professionInformation, { version: 1, searchedRooms: {}, foundItemAnchors: {}, monsterPings: {}, uses: {}, privateResults: {} });
  const ready = rig().rt; ready.state.lifecycle = 'READY'; delete ready.state.professionInformation;
  const before = JSON.stringify(ready.state);
  I.snapshot(ready, 'waiter');
  assert.equal(JSON.stringify(ready.state), before);
});
