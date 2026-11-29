'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const Faith = require('./profession-faith-leader.cjs');
const Room = require('../contract.cjs');
const C = require('./catalog.cjs');

function rig({ room = Room.layouts[0], tier = 1, now = 1000, targetHealth = 0 } = {}) {
  const state = {
    id: 'run:p010:1', scenarioId: 'H6-02.light-ritual', generation: 1, lifecycle: 'RUNNING',
    roomId: room.roomId, physicalRoomId: room.roomId, frameId: room.frameId, roomRevision: room.revision,
    extensions: { campaign: { runId: 'campaign-run', phaseId: 'phase-1' } }, anchorIds: C.roles.slice(),
    players: {
      leader: { id: 'leader', connected: true, classId: 'profession-91', professionTier: tier,
        health: 100, sanity: 100, nodeRole: 'hall', roomId: room.roomId, inventory: [] },
      teammate: { id: 'teammate', connected: true, classId: 'profession-1', professionTier: 1,
        health: targetHealth, sanity: 50, nodeRole: 'hall', roomId: room.roomId, inventory: [] }
    },
    objective: { roles: { 'pastoral-care:teammate': 'hall' }, holds: {} }
  };
  let clock = now, onNow = null;
  const rt = { state, room: structuredClone(room), now: () => { if (onNow) { const fn = onNow; onNow = null; fn(); } return clock; } };
  assert.equal(Faith.setup(rt), true);
  function nativeHold({ actorId = 'leader', targetId = 'teammate', holdId = 'hold-1', seq = 1, startedAt = clock } = {}) {
    const role = `pastoral-care:${targetId}`;
    state.objective.roles[role] = state.players[actorId].nodeRole;
    const hold = { actor: actorId, role, nodeRole: state.players[actorId].nodeRole, holdId, seq,
      startedAt, lastAt: clock, elapsed: 0, accountedAt: clock };
    state.objective.holds[actorId] = hold;
    return { hold, command: { actorId, targetId, holdId, seq } };
  }
  function startHold(options = {}) {
    const attempt = nativeHold(options);
    const token = Faith.begin(rt, attempt.command);
    r.activeAttempt = { ...attempt, token };
    return r.activeAttempt;
  }
  const r = { rt, state, get now() { return clock; }, setNow: n => { clock = n; }, onNow: fn => { onNow = fn; }, nativeHold, startHold, activeAttempt: null };
  return r;
}

function renewTo(r, time) {
  const attempt = r.activeAttempt;
  let at = r.now;
  while (at < time) {
    at = Math.min(time, at + 1000);
    r.setNow(at);
    const hold = r.state.objective?.holds?.leader;
    if (hold) hold.lastAt = at;
    if (attempt) Faith.observe(r.rt, attempt.token);
  }
}

function sourceRow(line) {
  return fs.readFileSync('gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md', 'utf8').split(/\r?\n/)[line - 1];
}

test('real HTTP UUID identities complete care and preserve canonical receipt validation', () => {
  for (const room of Room.layouts) {
    const r = rig({ room, tier: 3 });
    const ids = [1, 2, 3, 4].map(n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
    const [stateId, actorId, targetId, holdId] = ids;
    Faith.reset(r.rt);
    r.state.id = stateId;
    r.state.players = {
      [actorId]: { ...r.state.players.leader, id: actorId },
      [targetId]: { ...r.state.players.teammate, id: targetId, sanity: 95 }
    };
    delete r.state.professionFaithLeader;
    assert.equal(Faith.setup(r.rt), true);
    const { hold, token } = r.startHold({ actorId, targetId, holdId });
    for (const at of [2000, 3000, 4000]) {
      r.setNow(at); hold.lastAt = at;
      assert.equal(Faith.observe(r.rt, token), true);
    }
    const paid = Faith.confirm(r.rt, token);
    assert.equal(paid.committed, true);
    assert.equal(paid.receipt.commandId.length, 161);
    assert.equal(r.state.players[targetId].sanity, 100);
    assert.equal(Faith.snapshot(r.rt, actorId).results[0].sanityRestored, 5);
    assert.equal(Faith.validateState(r.rt, r.state.professionFaithLeader, 4000), true);
    const corrupt = structuredClone(r.state.professionFaithLeader);
    corrupt.receipts[0].commandId += 'x';
    assert.equal(Faith.validateState(r.rt, corrupt, 4000), false);
  }
});

test('P91 facts and locked provenance match exact UTF-8 source rows', () => {
  assert.equal(Faith.definitionValid(), true);
  assert.equal(Faith.DATA.sourceStatus, 'USER_LOCKED_2026-11-10');
  for (const row of Faith.DATA.source.rows) {
    const actual = sourceRow(row.line);
    assert.equal(actual, row.text, `source text line ${row.line}`);
    assert.equal(crypto.createHash('sha256').update(actual, 'utf8').digest('hex'), row.rowSha256, `row hash ${row.line}`);
  }
  assert.deepEqual(Faith.DATA.implementedTierFacts.map(x => x.sanityDelta), [10, 20, 30]);
  assert.deepEqual(Faith.DATA.availableTiers, [], 'public tier gate remains root-owned');
});

test('all source tiers require a full 3000ms teammate hold and cap Sanity at 100 in both rooms', () => {
  for (const room of Room.layouts) for (const [tier, delta] of [[1, 10], [2, 20], [3, 30]]) {
    const r = rig({ room, tier });
    r.state.players.teammate.sanity = 95;
    const { hold, token } = r.startHold({ holdId: `hold-${tier}`, seq: tier });
    renewTo(r, 1000 + 2999);
    assert.equal(Faith.confirm(r.rt, token), false, `${room.roomId} tier ${tier} before threshold`);
    assert.equal(r.state.players.teammate.sanity, 95);
    renewTo(r, 1000 + 3000);
    const result = Faith.confirm(r.rt, token);
    assert.equal(result.committed, true);
    assert.equal(result.receipt.sourceDelta, delta);
    assert.equal(result.receipt.sanityRestored, 5);
    assert.equal(r.state.players.teammate.sanity, 100);
    assert.equal(r.state.players.teammate.health, 0, 'downed teammate is not revived');
    assert.equal(hold.lastAt, r.now, 'uses the live native hold lease');
    assert.equal(Faith.validateState(r.rt, r.state.professionFaithLeader, r.now), true);
  }
});

test('each fresh native hold can heal again without a source-invented cooldown or use budget', () => {
  const r = rig({ tier: 1 });
  r.state.players.teammate.sanity = 40;
  let attempt = r.startHold({ holdId: 'one', seq: 1 });
  renewTo(r, 4000);
  assert.equal(Faith.confirm(r.rt, attempt.token).committed, true);
  attempt = r.startHold({ holdId: 'two', seq: 2, startedAt: 4000 });
  renewTo(r, 7000);
  assert.equal(Faith.confirm(r.rt, attempt.token).committed, true);
  assert.equal(r.state.players.teammate.sanity, 60);
  assert.equal(r.state.professionFaithLeader.receipts.length, 2);
});

test('wrong class/tier, self, disconnected recipient, foreign room and dead actor reject at begin', () => {
  const wrongClass = rig();
  wrongClass.state.players.leader.classId = 'profession-2';
  const wc = wrongClass.nativeHold();
  assert.throws(() => Faith.begin(wrongClass.rt, wc.command));

  const wrongTier = rig({ tier: 4 });
  const wt = wrongTier.nativeHold();
  assert.throws(() => Faith.begin(wrongTier.rt, wt.command));

  const self = rig();
  assert.throws(() => self.startHold({ targetId: 'leader' }));

  const disconnected = rig();
  disconnected.state.players.teammate.connected = false;
  const dc = disconnected.nativeHold();
  assert.throws(() => Faith.begin(disconnected.rt, dc.command));

  const foreign = rig();
  foreign.state.players.teammate.physicalRoomId = 'another-room';
  const fr = foreign.nativeHold();
  assert.throws(() => Faith.begin(foreign.rt, fr.command));

  const deadLeader = rig();
  deadLeader.state.players.leader.health = 0;
  const dl = deadLeader.nativeHold();
  assert.throws(() => Faith.begin(deadLeader.rt, dl.command));
});

test('active matching Web status requires the leader FREE but does not require teammate FREE', () => {
  const r = rig();
  r.state.scenarioId = 'H3-01.the-queen';
  delete r.state.professionFaithLeader;
  Faith.setup(r.rt);
  r.state.extensions.webHaunts = { scenarioId: r.state.scenarioId, status: 'ACTIVE', participants: {
    leader: { status: 'FREE' }, teammate: { status: 'WEB_REELED' }
  } };
  const started = r.startHold();
  renewTo(r, 4000);
  assert.equal(Faith.confirm(r.rt, started.token).committed, true);
  const frozenLeader = rig();
  frozenLeader.state.scenarioId = 'H3-01.the-queen';
  delete frozenLeader.state.professionFaithLeader;
  Faith.setup(frozenLeader.rt);
  frozenLeader.state.extensions.webHaunts = { scenarioId: frozenLeader.state.scenarioId, status: 'ACTIVE', participants: {
    leader: { status: 'WEB_REELED' }, teammate: { status: 'FREE' }
  } };
  const blocked = frozenLeader.nativeHold({ holdId: 'blocked', seq: 2 });
  assert.throws(() => Faith.begin(frozenLeader.rt, blocked.command));
});

test('same current anchor is accepted; invalid aliases and different positions reject', () => {
  const alias = rig();
  const attempt = alias.startHold();
  renewTo(alias, 4000);
  assert.equal(Faith.confirm(alias.rt, attempt.token).committed, true);

  const invalidAlias = rig();
  invalidAlias.rt.room.placements['hall-fork'] = 'hall';
  invalidAlias.state.players.leader.nodeRole = 'hall-fork';
  const ia = invalidAlias.nativeHold({ holdId: 'invalid-alias', seq: 2 });
  assert.throws(() => Faith.begin(invalidAlias.rt, ia.command), /context/i);

  const separate = rig();
  separate.state.players.teammate.nodeRole = 'hall-fork';
  separate.state.objective.roles['pastoral-care:teammate'] = 'hall';
  assert.throws(() => separate.startHold(), /share/i);
});

test('move-away interruption remains invalid after returning to the original anchor', () => {
  const r = rig();
  const { token } = r.startHold();
  r.state.players.leader.nodeRole = 'hall-fork';
  assert.equal(Faith.observe(r.rt, token), false);
  r.state.players.leader.nodeRole = 'hall';
  renewTo(r, 4000);
  assert.equal(Faith.confirm(r.rt, token), false);
  assert.equal(r.state.players.teammate.sanity, 50);
});

test('native hold identity, sequence, timestamp, lease and reset failures do not heal', () => {
  const copied = rig();
  const { token } = copied.startHold();
  copied.state.objective.holds.leader = { ...copied.state.objective.holds.leader };
  renewTo(copied, 4000);
  assert.equal(Faith.confirm(copied.rt, token), false, 'replacement hold object fails exact identity binding');

  const lease = rig();
  const leaseHold = lease.startHold();
  renewTo(lease, 2501);
  lease.setNow(4000);
  assert.equal(Faith.confirm(lease.rt, leaseHold.token).committed, true, '1499ms lease remains fresh at completion');

  const expiredLease = rig();
  const expiredHold = expiredLease.startHold();
  renewTo(expiredLease, 2500);
  expiredLease.setNow(4000);
  assert.equal(Faith.confirm(expiredLease.rt, expiredHold.token), false, '1500ms lease expires inclusively');

  const reset = rig();
  const resetHold = reset.startHold();
  Faith.reset(reset.rt);
  renewTo(reset, 4000);
  assert.equal(Faith.confirm(reset.rt, resetHold.token), false);
  assert.equal(reset.state.players.teammate.sanity, 50);
});

test('counterfeit token, future/negative timestamps and backwards clock cannot produce a receipt', () => {
  const forged = rig();
  const plan = forged.startHold();
  const counterfeit = Object.freeze(Object.create(null));
  renewTo(forged, 4000);
  assert.equal(Faith.confirm(forged.rt, counterfeit), false);
  assert.equal(Faith.confirm(forged.rt, plan.token).committed, true);

  for (const startedAt of [-1, 1001]) {
    const bad = rig({ now: 1000 });
    const invalid = bad.nativeHold({ startedAt });
    assert.throws(() => Faith.begin(bad.rt, invalid.command));
  }

  const backwards = rig();
  const b = backwards.startHold();
  backwards.setNow(999);
  assert.equal(Faith.confirm(backwards.rt, b.token), false);
  assert.equal(backwards.state.players.teammate.sanity, 50);
});

test('T3 selects one current active status at completion across stores and leaves all other records untouched', () => {
  const r = rig({ tier: 3 });
  r.state.worldEffects = { statuses: [] };
  r.state.statusCleanseItems = { statuses: [] };
  const { token } = r.startHold();
  const fear = { subjectType: 'player', subjectId: 'teammate', type: 'fear', sourceId: 'DEV-STIMULUS', phaseId: 'phase-1', roomId: r.state.roomId, expiresAt: 5000 };
  const secondFear = { subjectType: 'player', subjectId: 'teammate', type: 'fear', sourceId: 'DEV-STIMULUS', phaseId: 'phase-1', expiresAt: 6000 };
  const curse = { subjectType: 'player', subjectId: 'teammate', type: 'curse', sourceId: 'DEV-STIMULUS', phaseId: 'phase-1', metadata: { roomId: r.state.roomId }, expiresAt: 6000 };
  const panic = { subjectType: 'player', subjectId: 'teammate', type: 'panic', sourceId: 'DEV-STIMULUS', expiresAt: 6000 };
  const foreign = { subjectType: 'player', subjectId: 'leader', type: 'curse', sourceId: 'DEV-STIMULUS', expiresAt: 6000 };
  r.state.worldEffects.statuses.push(fear, secondFear, panic, foreign);
  r.state.statusCleanseItems.statuses.push(curse);
  r.state.players.teammate.sanity = 80;
  renewTo(r, 4000);
  const result = Faith.confirm(r.rt, token);
  assert.equal(result.receipt.clearedType, 'fear');
  assert.equal(result.receipt.sanityRestored, 20);
  assert.equal(r.state.players.teammate.sanity, 100);
  assert.equal(r.state.players.teammate.health, 0);
  assert.deepEqual(r.state.worldEffects.statuses, [secondFear, panic, foreign]);
  assert.deepEqual(r.state.statusCleanseItems.statuses, [curse]);
});

test('T3 completion-time selection ignores expired, wrong-phase, wrong-room and non-fear/curse records', () => {
  const r = rig({ tier: 3 });
  r.state.worldEffects = { statuses: [] };
  r.state.statusCleanseItems = { statuses: [] };
  const { token } = r.startHold();
  r.state.worldEffects.statuses.push(
    { subjectType: 'player', subjectId: 'teammate', type: 'fear', phaseId: 'phase-1', expiresAt: 3999 },
    { subjectType: 'player', subjectId: 'teammate', type: 'curse', phaseId: 'old-phase' },
    { subjectType: 'player', subjectId: 'teammate', type: 'curse', roomId: 'foreign-room' },
    { subjectType: 'player', subjectId: 'teammate', type: 'panic', expiresAt: 6000 }
  );
  r.state.players.teammate.sanity = 70;
  renewTo(r, 4000);
  const result = Faith.confirm(r.rt, token);
  assert.equal(result.receipt.clearedType, null);
  assert.equal(result.receipt.sanityRestored, 30);
  assert.equal(r.state.players.teammate.sanity, 100);
  assert.equal(r.state.worldEffects.statuses.length, 4);
});

test('status arriving during hold is selected at commit, while exact-expiry status is inactive', () => {
  const r = rig({ tier: 3 });
  r.state.worldEffects = { statuses: [] };
  const { token } = r.startHold();
  const arrived = { subjectType: 'player', subjectId: 'teammate', type: 'curse', phaseId: 'phase-1', expiresAt: 5000 };
  r.state.worldEffects.statuses.push(arrived);
  r.state.players.teammate.sanity = 20;
  renewTo(r, 4000);
  assert.equal(Faith.confirm(r.rt, token).receipt.clearedType, 'curse');
  assert.equal(r.state.worldEffects.statuses.length, 0);

  const expired = rig({ tier: 3 });
  expired.state.worldEffects = { statuses: [] };
  const e = expired.startHold();
  expired.state.worldEffects.statuses.push({ subjectType: 'player', subjectId: 'teammate', type: 'fear', phaseId: 'phase-1', expiresAt: 4000 });
  renewTo(expired, 4000);
  assert.equal(Faith.confirm(expired.rt, e.token).receipt.clearedType, null);
  assert.equal(expired.state.worldEffects.statuses.length, 1);
});

test('T3 at Sanity cap still clears one, and no-status path still restores source Sanity', () => {
  const capped = rig({ tier: 3 });
  capped.state.worldEffects = { statuses: [{ subjectType: 'player', subjectId: 'teammate', type: 'curse', phaseId: 'phase-1' }] };
  capped.state.players.teammate.sanity = 100;
  const c = capped.startHold();
  renewTo(capped, 4000);
  assert.equal(Faith.confirm(capped.rt, c.token).receipt.clearedType, 'curse');
  assert.equal(capped.state.players.teammate.sanity, 100);

  const none = rig({ tier: 3 });
  none.state.players.teammate.sanity = 25;
  const n = none.startHold();
  renewTo(none, 4000);
  assert.equal(Faith.confirm(none.rt, n.token).receipt.sanityRestored, 30);
  assert.equal(none.state.players.teammate.sanity, 55);
});

test('read-only status or receipt destinations reject atomically without healing', () => {
  const status = rig({ tier: 3 });
  status.state.worldEffects = { statuses: [{ subjectType: 'player', subjectId: 'teammate', type: 'fear', phaseId: 'phase-1' }] };
  Object.defineProperty(status.state.worldEffects, 'statuses', { value: status.state.worldEffects.statuses, writable: false, enumerable: true, configurable: false });
  const st = status.startHold();
  renewTo(status, 4000);
  assert.equal(Faith.confirm(status.rt, st.token), false);
  assert.equal(status.state.players.teammate.sanity, 50);
  assert.equal(status.state.worldEffects.statuses.length, 1);
  assert.equal(status.state.professionFaithLeader.receipts.length, 0);

  const ledger = rig({ tier: 1 });
  Object.defineProperty(ledger.state, 'professionFaithLeader', { value: ledger.state.professionFaithLeader, writable: false, enumerable: true, configurable: false });
  const l = ledger.startHold();
  renewTo(ledger, 4000);
  assert.equal(Faith.confirm(ledger.rt, l.token), false);
  assert.equal(ledger.state.players.teammate.sanity, 50);
});

test('callback clock mutation is revalidated and status changes are read after the final clock sample', () => {
  const r = rig({ tier: 3 });
  r.state.worldEffects = { statuses: [] };
  const { token } = r.startHold();
  renewTo(r, 4000);
  const arrived = { subjectType: 'player', subjectId: 'teammate', type: 'fear', phaseId: 'phase-1', expiresAt: 6000 };
  r.onNow(() => r.state.worldEffects.statuses.push(arrived));
  const result = Faith.confirm(r.rt, token);
  assert.equal(result.receipt.clearedType, 'fear');
  assert.equal(r.state.worldEffects.statuses.length, 0);

  const replaced = rig({ tier: 1 });
  const attempt = replaced.startHold();
  renewTo(replaced, 4000);
  replaced.onNow(() => { replaced.rt.state = { ...replaced.state, id: 'replacement' }; });
  assert.equal(Faith.confirm(replaced.rt, attempt.token), false);
  assert.equal(replaced.state.players.teammate.sanity, 50);
});

test('duplicate confirmation is idempotent, token stays opaque, and reset preserves committed receipts', () => {
  const r = rig({ tier: 2 });
  const { token } = r.startHold();
  assert.deepEqual(Object.keys(token), []);
  assert.equal(JSON.stringify(token), '{}');
  renewTo(r, 4000);
  const first = Faith.confirm(r.rt, token);
  assert.equal(first.committed, true);
  const after = r.state.players.teammate.sanity;
  const replay = Faith.confirm(r.rt, token);
  assert.equal(replay.committed, false);
  assert.equal(replay.duplicate, true);
  assert.equal(r.state.players.teammate.sanity, after);
  const other = rig();
  assert.equal(Faith.confirm(other.rt, token), false, 'token cannot cross runtime identity');
  Faith.reset(r.rt);
  assert.equal(r.state.professionFaithLeader.receipts.length, 1, 'reset revokes attempts, not committed history');
  assert.equal(Faith.validateState(r.rt, r.state.professionFaithLeader, r.now), true);
  assert.equal(Faith.confirm(r.rt, token), false, 'reset also revokes a completed opaque token');

  const stale = rig({ tier: 1 });
  const done = stale.startHold();
  renewTo(stale, 4000);
  assert.equal(Faith.confirm(stale.rt, done.token).committed, true);
  stale.state.extensions.campaign.phaseId = 'phase-2';
  assert.equal(Faith.confirm(stale.rt, done.token), false, 'changed phase cannot project old receipt');
  stale.state.extensions.campaign.phaseId = 'phase-1';
  assert.equal(Faith.confirm(stale.rt, done.token), false, 'restoring context cannot revive rejected receipt token');
});

test('checkpoint validation and own-only snapshots are detached, pure and redact other players', () => {
  const r = rig({ tier: 1 });
  assert.equal(Faith.validateState(r.rt, undefined, r.now), true);
  assert.equal(Object.hasOwn(r.state, 'professionFaithLeader'), true, 'setup initializes only for P91 in this fixture');
  const before = JSON.stringify(r.state.professionFaithLeader);
  assert.deepEqual(Faith.snapshot(r.rt, 'stranger'), { available: false, availableTiers: [], results: [] });
  assert.deepEqual(Faith.snapshot(r.rt, 'leader').availableTiers, []);
  assert.equal(JSON.stringify(r.state.professionFaithLeader), before, 'snapshot did not mutate ledger');
  const bad = structuredClone(r.state.professionFaithLeader);
  bad.phaseId = 'foreign-phase';
  assert.equal(Faith.validateState(r.rt, bad, r.now), false);
});

// Native input, failed callbacks and reset epochs are independent boundaries.
for (const room of Room.layouts) {
  test(`observing a hold cannot extend its native renewal lease: ${room.roomId}`, () => {
    for (const gap of [1499, 1500, 1501]) {
      const r = rig({ room, tier: 3 }), { token, hold } = r.startHold();
      r.setNow(2000);
      assert.equal(Faith.observe(r.rt, token), true, 'polling while input is fresh');
      assert.equal(hold.lastAt, 1000, 'observation is not input');
      r.setNow(1000 + gap); hold.lastAt = r.now;
      assert.equal(Faith.observe(r.rt, token), gap < 1500);
      renewTo(r, 4000);
      const result = Faith.confirm(r.rt, token);
      assert.equal(Boolean(result), gap < 1500);
      assert.equal(r.state.players.teammate.sanity, gap < 1500 ? 80 : 50);
    }
  });

  test(`failed input boundaries revoke prior attempts permanently: ${room.roomId}`, () => {
    for (const stage of ['begin', 'observe', 'confirm']) for (const throwing of [false, true]) {
      const r = rig({ room, tier: 3 }), attempt = r.startHold();
      renewTo(r, 4000);
      const campaign = r.state.extensions.campaign;
      r.onNow(() => {
        campaign.phaseId = 'changed-phase';
        if (throwing) throw Error('clock callback failed');
      });
      const run = () => stage === 'begin' ? Faith.begin(r.rt, attempt.command)
        : stage === 'observe' ? Faith.observe(r.rt, attempt.token) : Faith.confirm(r.rt, attempt.token);
      if (throwing || stage === 'begin') assert.throws(run);
      else assert.equal(run(), false);
      campaign.phaseId = 'phase-1';
      assert.equal(Faith.confirm(r.rt, attempt.token), false, `${stage}/${throwing} cannot revive`);
      assert.equal(r.state.players.teammate.sanity, 50);
      assert.deepEqual(r.state.professionFaithLeader.receipts, []);
    }
  });

  test(`begin captures the reset epoch before calling the clock: ${room.roomId}`, () => {
    for (const hasPreviousAttempt of [false, true]) {
      const r = rig({ room, tier: 1 });
      const attempt = hasPreviousAttempt ? r.startHold() : r.nativeHold();
      if (hasPreviousAttempt) renewTo(r, 4000);
      r.onNow(() => Faith.reset(r.rt));
      assert.throws(() => Faith.begin(r.rt, attempt.command), /clock\/context/);
      if (attempt.token) assert.equal(Faith.confirm(r.rt, attempt.token), false);
      assert.equal(r.state.players.teammate.sanity, 50);
      r.setNow(5000);
      const fresh = r.startHold({ holdId: 'fresh', seq: 2 });
      renewTo(r, 8000);
      assert.equal(Faith.confirm(r.rt, fresh.token).committed, true, 'a fresh gesture has no invented budget');
      assert.equal(r.state.players.teammate.sanity, 60);
    }
  });
}
