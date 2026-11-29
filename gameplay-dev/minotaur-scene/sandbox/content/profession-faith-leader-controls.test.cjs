const test = require('node:test');
const assert = require('node:assert/strict');

let pastoralCareView;
test('loads the isolated browser helper as ESM', async () => {
  ({ pastoralCareView } = await import('./profession-faith-leader-controls.mjs'));
  assert.equal(typeof pastoralCareView, 'function');
});

function fixture(overrides = {}) {
  const state = {
    lifecycle: 'RUNNING',
    players: {
      leader: { id: 'leader', name: 'Leader', connected: true, health: 100, classId: 'profession-91', professionTier: 2 },
      target: { id: 'target', name: 'Downed teammate', connected: true, health: 0, classId: 'profession-1', professionTier: 1, nodeRole: 'hall-fork' },
      other: { id: 'other', name: 'Other', connected: true, health: 100, classId: 'profession-1', professionTier: 1 },
    },
  };
  state.players.leader.faithLeader = {
    available: true,
    availableTiers: [1, 2, 3],
    targets: [{ id: 'target', name: 'Downed teammate' }],
    active: null,
    results: [],
  };
  return Object.assign(state, overrides);
}

test('gates anonymous, non-P91, unavailable, non-running, downed or disconnected actors', async () => {
  if (!pastoralCareView) ({ pastoralCareView } = await import('./profession-faith-leader-controls.mjs'));
  const base = fixture();
  assert.deepEqual(pastoralCareView(base, null), { visible: false, options: [], allowedRoles: [], progressText: '', resultText: '' });
  assert.equal(pastoralCareView(base, 'other').visible, false);
  assert.equal(pastoralCareView({ ...base, lifecycle: 'READY' }, 'leader').visible, false);
  assert.equal(pastoralCareView({ ...base, players: { ...base.players, leader: { ...base.players.leader, health: 0 } } }, 'leader').visible, false);
  assert.equal(pastoralCareView({ ...base, players: { ...base.players, leader: { ...base.players.leader, connected: false } } }, 'leader').visible, false);
  const noProjection = structuredClone(base); noProjection.players.leader.faithLeader.available = false;
  assert.deepEqual(pastoralCareView(noProjection, 'leader').options, []);
  const wrongTier = structuredClone(base); wrongTier.players.leader.professionTier = 3; wrongTier.players.leader.faithLeader.availableTiers = [1, 2];
  assert.deepEqual(pastoralCareView(wrongTier, 'leader').options, []);
});

test('offers only current supplied connected teammate targets, including downed recipients and role aliases', async () => {
  if (!pastoralCareView) ({ pastoralCareView } = await import('./profession-faith-leader-controls.mjs'));
  const state = fixture();
  state.players.leader.faithLeader.targets.push(
    { id: 'leader', name: 'Leader' },
    { id: 'stale', name: 'Stale' },
    { id: 'other', name: 'Other' },
    { id: 'target', name: 'Duplicate' },
    { id: '', name: 'Empty' },
    null,
    { id: 'other', name: '' },
  );
  state.players.other.connected = false;
  const view = pastoralCareView(state, 'leader');
  assert.equal(view.visible, true);
  assert.deepEqual(view.options, [['pastoral-care:target', 'Pastoral Care: Downed teammate (hold 3s)']]);
  assert.deepEqual(view.allowedRoles, ['pastoral-care:target']);
  assert.equal(view.progressText, '');
});

test('uses bounded server progress only and renders the 3000ms boundary without local timing', async () => {
  if (!pastoralCareView) ({ pastoralCareView } = await import('./profession-faith-leader-controls.mjs'));
  const state = fixture();
  state.players.leader.faithLeader.active = { targetId: 'target', elapsedMs: 3100, durationMs: 3000 };
  assert.equal(pastoralCareView(state, 'leader').progressText, 'Pastoral Care: simulated teammate care; hold 3s. 3000/3000 ms.');
  state.players.leader.faithLeader.active.elapsedMs = 2999;
  assert.match(pastoralCareView(state, 'leader').progressText, /2999\/3000 ms/);
  state.players.leader.faithLeader.active.elapsedMs = Infinity;
  assert.match(pastoralCareView(state, 'leader').progressText, /0\/3000 ms/);
  state.players.leader.faithLeader.active.elapsedMs = -5;
  assert.match(pastoralCareView(state, 'leader').progressText, /0\/3000 ms/);
});

test('shows only viewer actor or recipient results and excludes malformed DTOs and peer results', async () => {
  if (!pastoralCareView) ({ pastoralCareView } = await import('./profession-faith-leader-controls.mjs'));
  const state = fixture();
  state.players.leader.faithLeader.available = false;
  state.players.leader.faithLeader.results = [
    { commandId: 'a1', actorId: 'leader', targetId: 'target', tier: 2, sanityRestored: 20, clearedType: null, completedAt: 1 },
    { commandId: 'b1', actorId: 'other', targetId: 'leader', tier: 3, sanityRestored: 30, clearedType: 'fear', completedAt: 2 },
    { commandId: 'c1', actorId: 'other', targetId: 'target', tier: 1, sanityRestored: 10, clearedType: null, completedAt: 3 },
    { commandId: 'bad', actorId: 'leader', targetId: 'target', tier: 3, sanityRestored: 30, clearedType: 'panic', completedAt: 4 },
    { actorId: 'leader', targetId: 'target', tier: 1, sanityRestored: 10, clearedType: null, completedAt: 5 },
  ];
  const view = pastoralCareView(state, 'leader');
  assert.equal(view.visible, true);
  assert.equal(view.options.length, 0);
  assert.equal(view.resultText, 'Pastoral Care completed: +20 Sanity. Pastoral Care completed: +30 Sanity; cleared one fear.');
  assert.doesNotMatch(view.resultText, /commandId|other|target/);
  state.players.target.faithLeader = { available: false, availableTiers: [], targets: [], active: null, results: [state.players.leader.faithLeader.results[0]] };
  assert.equal(pastoralCareView(state, 'target').resultText, 'Pastoral Care completed: +20 Sanity.');
  assert.equal(pastoralCareView(state, 'other').resultText, '');
});

test('capped healing remains visible and source hold duration cannot be shortened by a DTO', async () => {
  if (!pastoralCareView) ({ pastoralCareView } = await import('./profession-faith-leader-controls.mjs'));
  const state = fixture();
  state.players.leader.faithLeader.results = [{ commandId: 'capped', actorId: 'leader', targetId: 'target', tier: 2, sanityRestored: 5, clearedType: null, completedAt: 1 }];
  state.players.leader.faithLeader.active = { targetId: 'target', elapsedMs: 1500, durationMs: 1 };
  assert.match(pastoralCareView(state, 'leader').resultText, /\+5 Sanity/);
  assert.match(pastoralCareView(state, 'leader').progressText, /1500\/3000 ms/);
  state.players.leader.id = 'replaced';
  assert.equal(pastoralCareView(state, 'leader').visible, false);
});

test('is read-only, returns detached arrays, and removes options immediately with stale projection', async () => {
  if (!pastoralCareView) ({ pastoralCareView } = await import('./profession-faith-leader-controls.mjs'));
  const state = fixture();
  const before = structuredClone(state);
  const first = pastoralCareView(state, 'leader');
  first.options[0][0] = 'changed'; first.allowedRoles.push('changed');
  assert.deepEqual(state, before);
  assert.deepEqual(pastoralCareView(state, 'leader').allowedRoles, ['pastoral-care:target']);
  state.players.leader.faithLeader.available = false;
  assert.deepEqual(pastoralCareView(state, 'leader').options, []);
});
