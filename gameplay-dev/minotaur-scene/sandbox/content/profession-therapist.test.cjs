'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Campaign = require('./campaign-lifecycle.cjs');
const Therapist = require('./profession-therapist.cjs');

const definitionId = Campaign.definitions[0].id;
function partyPlayers(options = {}) {
  return {
    host: { id: 'host', connected: true, health: 100, sanity: options.hostSanity ?? 50, roomId: options.hostRoom ?? 'room-a', nodeRole: 'hall', classId: options.hostClass ?? 'profession-51', professionTier: options.hostTier ?? 1 },
    p2: { id: 'p2', connected: true, health: options.p2Health ?? 100, sanity: options.p2Sanity ?? 50, roomId: options.p2Room ?? 'room-a', nodeRole: 'corner-a', classId: options.p2Class ?? 'profession-1', professionTier: 1 },
    ...(options.secondTherapist ? { p3: { id: 'p3', connected: true, health: 100, sanity: options.p3Sanity ?? 50, roomId: 'room-a', nodeRole: 'corner-b', classId: 'profession-51', professionTier: options.p3Tier ?? 2 } } : {}),
    ...(options.disconnected ? { offline: { id: 'offline', connected: false, health: 100, sanity: 40, roomId: 'room-a', nodeRole: 'hall', classId: 'profession-1', professionTier: 1 } } : {}),
    ...(options.lateJoin ? { late: { id: 'late', connected: true, health: 100, sanity: 40, roomId: 'room-a', nodeRole: 'hall', classId: 'profession-51', professionTier: 2 } } : {}),
    ...(options.spectator ? { spectator: { id: 'spectator', connected: true, health: 100, sanity: 40, roomId: 'room-a', nodeRole: 'hall', classId: 'profession-51', professionTier: 1 } } : {})
  };
}
function createCampaign(phase = 'R1', now = 1000) {
  let campaign = Campaign.createCampaign(definitionId, 'PROGRESSIVE', { runId: `run-${phase}`, hostActorId: 'host', layoutId: 'room-a', partyAtStart: ['host', 'p2', ...(phase === 'R2' ? ['p3'] : [])], seed: 77, now });
  if (phase === 'PREP') return campaign;
  const prep = Campaign.createPhaseReporter(definitionId, 'PREP', evidence => evidence?.fixture === 'prep');
  campaign = Campaign.reportPhaseOutcome(campaign, prep, { fixture: 'prep' }, now + 1);
  if (phase === 'R1') return campaign;
  const r1 = Campaign.createPhaseReporter(definitionId, 'R1', evidence => evidence?.fixture === 'r1');
  campaign = Campaign.reportPhaseOutcome(campaign, r1, { fixture: 'r1' }, now + 2);
  if (phase === 'BREATHER_1') return campaign;
  campaign = Campaign.advanceBreather(campaign, { actorId: 'host', now: now + 3 });
  if (phase === 'R2') return campaign;
  throw new Error(`Unsupported test phase ${phase}`);
}
function fixture(options = {}) {
  const campaign = createCampaign(options.phase || 'R1', options.now ?? 1000);
  const state = {
    id: 'session-1', generation: 1, lifecycle: options.lifecycle || 'RUNNING', roomId: 'room-a',
    players: partyPlayers(options), campaign,
    items: {}, events: []
  };
  if (options.campaignPath === 'extensions') { delete state.campaign; state.extensions = { campaign }; }
  let clock = options.now ?? 1000;
  const rt = { state, now: () => clock, advance: ms => { clock += ms; }, setNow: value => { clock = value; } };
  return { rt, state, advance: rt.advance, setNow: rt.setNow };
}
function reporter(phase, predicate = evidence => evidence?.fixture === `complete-${phase}`) {
  return Campaign.createPhaseReporter(definitionId, phase, predicate);
}
function prepare(f, phase = 'R1', evidence = { fixture: `complete-${phase}` }) {
  return Therapist.prepareBreatherEntry(f.rt, { reporter: reporter(phase), evidence });
}
function rowById(source, id) { return source.toString('utf8').split(/\r?\n/).find(line => line.startsWith(`| ${id} |`)); }

test('P51 canonical UTF-8 row, exact hash, user-locked status, and tier availability remain explicit', () => {
  Therapist.validateDefinition();
  const master = path.resolve(__dirname, '../../../full-roster-20261121/Item Buff Table and Profession Passives.md');
  const bytes = fs.readFileSync(master), row = rowById(bytes, 'Therapist');
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), Therapist.DATA.source.masterSha256);
  assert.equal(crypto.createHash('sha256').update(row, 'utf8').digest('hex'), Therapist.DATA.source.rowSha256);
  assert.equal(Therapist.DATA.source.line, 801);
  assert.deepEqual(Therapist.DATA.availableTiers, []);
  assert.equal(Therapist.DATA.sourceStatus.startsWith('USER-LOCKED'), true);
});

test('accepted R1 completion atomically applies exact T1 pulse to every connected party player in the physical room', () => {
  const f = fixture({ hostSanity: 95, p2Sanity: 0, p2Health: 0, disconnected: true, lateJoin: true, spectator: true });
  f.state.players.host.health = 0; // A passive source has no living-only restriction.
  Therapist.setup(f.rt);
  const pending = prepare(f);
  assert.equal(pending.phaseId, 'run-R1:BREATHER_1');
  const result = Therapist.commitBreatherEntry(f.rt, pending.plan);
  assert.deepEqual(result, { accepted: true, phaseId: 'run-R1:BREATHER_1', sourceCount: 1, entryKeys: [JSON.stringify(['run-R1', 'run-R1:BREATHER_1', 'host', 'profession-51'])], changedPlayers: 2 });
  assert.equal(f.state.campaign.phase, 'BREATHER_1');
  assert.equal(f.state.players.host.sanity, 100);
  assert.equal(f.state.players.p2.sanity, 10, 'downed same-room party member receives Sanity only');
  assert.equal(f.state.players.p2.health, 0, 'Sanity pulse does not revive or heal Health');
  assert.equal(f.state.players.offline.sanity, 40, 'disconnected body is not treated as currently present by the DEV presence proxy');
  assert.equal(f.state.players.late.sanity, 40, 'late join is outside frozen campaign party');
  assert.equal(f.state.players.spectator.sanity, 40, 'unknown nonparty identity is excluded');
  assert.equal(f.state.professionTherapist.entries.length, 1);
  assert.equal(f.state.events.length, 0, 'no public per-player healing event is emitted');
});

test('two source Therapists each contribute their tier pulse, sequentially capped at 100', () => {
  const f = fixture({ hostSanity: 75, p2Sanity: 89, secondTherapist: true, p3Sanity: 0, hostTier: 1, p3Tier: 2 });
  f.state.campaign.partyAtStart.push('p3');
  Therapist.setup(f.rt);
  const pending = prepare(f);
  assert.equal(pending.therapistSources, 2);
  const result = Therapist.commitBreatherEntry(f.rt, pending.plan);
  assert.equal(result.sourceCount, 2);
  assert.equal(f.state.players.host.sanity, 100, '75 +10 +20 caps at 100');
  assert.equal(f.state.players.p2.sanity, 100, '89 +10 +20 caps at 100');
  assert.equal(f.state.players.p3.sanity, 30, 'therapist also receives the other source pulse');
  assert.deepEqual(f.state.professionTherapist.entries.map(entry => entry.tier), [1, 2]);
});

test('T2 restores exactly 20 at the second accepted breather; same room spans anchor roles', () => {
  const f = fixture({ hostSanity: 99, p2Sanity: 21, hostTier: 2, hostRoom: 'room-a', p2Room: 'room-a' });
  // Record the first accepted breather with no Therapist source, then make the
  // source eligible for the second entry. This exercises the required zero pulse receipt.
  f.state.players.host.classId = 'profession-1';
  Therapist.setup(f.rt);
  assert.equal(prepare(f).therapistSources, 0);
  Therapist.commitBreatherEntry(f.rt, prepare(f).plan);
  f.state.campaign = Campaign.advanceBreather(f.state.campaign, { actorId: 'host', now: 1200 });
  f.setNow(1300);
  f.state.players.host.classId = 'profession-51';
  f.state.players.host.nodeRole = 'hall';
  f.state.players.p2.nodeRole = 'corner-b';
  const pending = prepare(f, 'R2');
  assert.equal(pending.phaseId, 'run-R1:BREATHER_2');
  Therapist.commitBreatherEntry(f.rt, pending.plan);
  assert.equal(f.state.campaign.phase, 'BREATHER_2');
  assert.equal(f.state.players.host.sanity, 100);
  assert.equal(f.state.players.p2.sanity, 41);
  assert.equal(f.state.professionTherapist.entries[0].sanity, 20);
});

test('same-run phase progression produces distinct once-per-entry budgets, while restored entry cannot be replayed', () => {
  const f = fixture(); Therapist.setup(f.rt);
  const first = prepare(f); Therapist.commitBreatherEntry(f.rt, first.plan);
  f.state.campaign = Campaign.advanceBreather(f.state.campaign, { actorId: 'host', now: 1100 });
  const before = f.state.players.host.sanity;
  const second = prepare(f, 'R2'); Therapist.commitBreatherEntry(f.rt, second.plan);
  assert.equal(f.state.players.host.sanity, Math.min(100, before + 10));
  assert.equal(f.state.professionTherapist.entries.length, 2);
  const saved = JSON.parse(JSON.stringify(f.state));
  const restored = { ...f.rt, state: saved };
  assert.equal(Therapist.validateState(restored), true);
  assert.equal(Therapist.snapshot(restored, 'host').ownBreatherEntries.length, 2);
  assert.throws(() => Therapist.prepareBreatherEntry(restored, { reporter: reporter('R2'), evidence: { fixture: 'complete-R2' } }), /R1\/R2 completion|Only an accepted/);
});

test('campaign report requires an opaque registered source reporter and a passed real predicate', () => {
  const f = fixture(); Therapist.setup(f.rt);
  const before = JSON.stringify(f.state);
  assert.throws(() => Therapist.prepareBreatherEntry(f.rt, { reporter: {}, evidence: { fixture: 'complete-R1' } }), /registered content-handler/);
  const wrong = reporter('R1', () => false);
  assert.throws(() => Therapist.prepareBreatherEntry(f.rt, { reporter: wrong, evidence: { fixture: 'complete-R1' } }), /predicate was not satisfied/);
  assert.equal(JSON.stringify(f.state), before);
});

test('R1/R2 entry only: no heal on PREP, breather exit, R3, DEV_FINALE, STOP, or late manual callback', () => {
  for (const phase of ['PREP', 'BREATHER_1', 'R3', 'DEV_FINALE']) {
    const f = fixture();
    f.state.campaign = Campaign.createCampaign(definitionId, phase === 'DEV_FINALE' ? 'DEV_FINALE' : 'PROGRESSIVE', { runId: `run-${phase}`, hostActorId: 'host', layoutId: 'room-a', partyAtStart: ['host', 'p2'], seed: 9, now: 10 });
    if (phase === 'BREATHER_1' || phase === 'R3') {
      const prepReporter = Campaign.createPhaseReporter(definitionId, 'PREP', () => true);
      f.state.campaign = Campaign.reportPhaseOutcome(f.state.campaign, prepReporter, {}, 11);
      const r1 = reporter('R1');
      f.state.campaign = Campaign.reportPhaseOutcome(f.state.campaign, r1, { fixture: 'complete-R1' }, 12);
      if (phase === 'R3') {
        f.state.campaign = Campaign.advanceBreather(f.state.campaign, { actorId: 'host', now: 13 });
        f.state.campaign = Campaign.reportPhaseOutcome(f.state.campaign, reporter('R2'), { fixture: 'complete-R2' }, 14);
        f.state.campaign = Campaign.advanceBreather(f.state.campaign, { actorId: 'host', now: 15 });
      }
    }
    if (phase === 'BREATHER_1' || phase === 'R3') {
      const before = JSON.stringify(f.state);
      assert.throws(() => Therapist.setup(f.rt), /missing its processed-entry marker/);
      assert.equal(JSON.stringify(f.state), before);
      continue;
    }
    Therapist.setup(f.rt);
    const before = JSON.stringify(f.state);
    assert.throws(() => Therapist.prepareBreatherEntry(f.rt, { reporter: reporter('R1'), evidence: { fixture: 'complete-R1' } }), /Only an accepted R1\/R2 completion/);
    assert.equal(JSON.stringify(f.state), before);
  }
  const f = fixture({ lifecycle: 'STOPPED' }); Therapist.setup(f.rt);
  assert.throws(() => prepare(f), /running campaign runtime/);
});

test('ordinary forward clock between plan and commit is allowed; rollback and unsafe samples reject before mutation', () => {
  const f = fixture(); Therapist.setup(f.rt);
  const plan = prepare(f); f.advance(25);
  Therapist.commitBreatherEntry(f.rt, plan.plan);
  const g = fixture(); Therapist.setup(g.rt);
  const pending = prepare(g); g.setNow(999);
  const before = JSON.stringify(g.state);
  assert.throws(() => Therapist.commitBreatherEntry(g.rt, pending.plan), /clock moved backwards/);
  assert.equal(JSON.stringify(g.state), before);
  const h = fixture(); Therapist.setup(h.rt); h.setNow(Number.MAX_SAFE_INTEGER + 1);
  assert.throws(() => prepare(h), /Invalid runtime clock/);
});

test('state, campaign, room, participant presence, class, tier, or Sanity mutation invalidates an opaque plan without pulse', () => {
  const mutations = [
    f => { f.state.players.p2.sanity = 55; },
    f => { f.state.players.p2.roomId = 'room-b'; },
    f => { f.state.players.host.connected = false; },
    f => { f.state.players.host.professionTier = 2; },
    f => { f.state.roomId = 'room-b'; },
    f => { f.state.campaign.phaseId = 'fake'; }
  ];
  for (const mutate of mutations) {
    const f = fixture(); Therapist.setup(f.rt); const pending = prepare(f); mutate(f);
    assert.throws(() => Therapist.commitBreatherEntry(f.rt, pending.plan));
    assert.equal(f.state.players.host.sanity, 50);
    assert.equal(f.state.professionTherapist.entries.length, 0);
  }
});

test('reset revokes plans, forged/foreign/replayed plans fail, and a retry cannot apply twice', () => {
  const f = fixture(), g = fixture(); Therapist.setup(f.rt); Therapist.setup(g.rt);
  const prepared = prepare(f);
  assert.throws(() => Therapist.commitBreatherEntry(g.rt, prepared.plan), /Invalid, foreign/);
  assert.throws(() => Therapist.commitBreatherEntry(f.rt, {}), /Invalid, foreign/);
  Therapist.reset(f.rt);
  assert.throws(() => Therapist.commitBreatherEntry(f.rt, prepared.plan), /plan was reset/);
  Therapist.setup(f.rt);
  const accepted = prepare(f); Therapist.commitBreatherEntry(f.rt, accepted.plan);
  assert.throws(() => Therapist.commitBreatherEntry(f.rt, accepted.plan), /consumed/);
  assert.equal(f.state.players.host.sanity, 60);
});

test('cleanup preserves same-run budgets; only an explicit new PREP run can reset their ledger', () => {
  const f = fixture(); Therapist.setup(f.rt);
  const pending = prepare(f); Therapist.commitBreatherEntry(f.rt, pending.plan);
  const saved = JSON.stringify(f.state.professionTherapist.entries);
  Therapist.reset(f.rt);
  assert.equal(JSON.stringify(f.state.professionTherapist.entries), saved);
  f.state.campaign = Campaign.createCampaign(definitionId, 'PROGRESSIVE', { runId: 'brand-new-run', hostActorId: 'host', layoutId: 'room-a', partyAtStart: ['host', 'p2'], seed: 18, now: 2000 });
  Therapist.reset(f.rt);
  assert.equal(f.state.professionTherapist.runId, 'brand-new-run');
  assert.deepEqual(f.state.professionTherapist.entries, []);
});

test('readonly campaign or recipient fields reject before any partial campaign/health/sanity change', () => {
  for (const freeze of [
    f => Object.defineProperty(f.state.players.p2, 'sanity', { value: 50, writable: false, enumerable: true, configurable: true }),
    f => Object.defineProperty(f.state, 'campaign', { value: f.state.campaign, writable: false, enumerable: true, configurable: true })
  ]) {
    const f = fixture(); Therapist.setup(f.rt); const pending = prepare(f); freeze(f);
    const oldCampaign = JSON.stringify(f.state.campaign), oldSanity = f.state.players.host.sanity;
    assert.throws(() => Therapist.commitBreatherEntry(f.rt, pending.plan), /writable/);
    assert.equal(JSON.stringify(f.state.campaign), oldCampaign);
    assert.equal(f.state.players.host.sanity, oldSanity);
    assert.equal(f.state.professionTherapist.entries.length, 0);
  }
});

test('checkpoint validation is pure, run/definition bound, and snapshot exposes only own source receipts', () => {
  const f = fixture({ secondTherapist: true });
  f.state.campaign.partyAtStart.push('p3');
  Therapist.setup(f.rt);
  const plan = prepare(f); Therapist.commitBreatherEntry(f.rt, plan.plan);
  const before = JSON.stringify(f.state.professionTherapist);
  assert.equal(Therapist.validateState(f.rt), true);
  assert.equal(JSON.stringify(f.state.professionTherapist), before);
  const p2View = Therapist.snapshot(f.rt, 'p2');
  assert.deepEqual(p2View, { professionId: 'profession-51', availableTiers: [], sourceId: Therapist.DATA.source.rowSha256, ownBreatherEntries: [] });
  const hostView = Therapist.snapshot(f.rt, 'host');
  assert.equal(hostView.ownBreatherEntries.length, 1);
  assert.equal(JSON.stringify(hostView).includes('p2'), false);
  const otherRun = fixture();
  otherRun.state.professionTherapist = f.state.professionTherapist;
  assert.throws(() => Therapist.validateState(otherRun.rt), /Invalid Therapist checkpoint ledger|ahead of campaign phase|processed marker/);
  const malformed = JSON.parse(before); malformed.entries[0].recipients[0].after = 101;
  assert.throws(() => Therapist.validateState(f.rt, malformed), /Invalid Therapist Sanity result/);
  assert.equal(JSON.stringify(f.state.professionTherapist), before);
});

test('extensions.campaign is supported as an authoritative attachment and conflicting aliases fail closed', () => {
  const f = fixture({ campaignPath: 'extensions' }); Therapist.setup(f.rt);
  const pending = prepare(f); Therapist.commitBreatherEntry(f.rt, pending.plan);
  assert.equal(f.state.extensions.campaign.phase, 'BREATHER_1');
  const g = fixture(); g.state.extensions = { campaign: { ...g.state.campaign } };
  assert.throws(() => Therapist.setup(g.rt), /one authoritative attachment/);
});

test('reporter, clock and equal-clone replacements cannot detach campaign, roster, room or ledger authority', () => {
  const replace = (mode) => {
    const f = fixture(); Therapist.setup(f.rt);
    const fromReporter = predicate => Therapist.prepareBreatherEntry(f.rt, { reporter: reporter('R1', predicate), evidence: { fixture: 'complete-R1' } });
    if (mode === 'report-player') assert.throws(() => fromReporter(() => { f.state.players.p2 = { ...f.state.players.p2 }; return true; }), /identity changed/);
    if (mode === 'report-reset') assert.throws(() => fromReporter(() => { Therapist.reset(f.rt); return true; }), /reset/);
    if (mode === 'clock-state') {
      const state = f.state;
      f.rt.now = () => { f.rt.state = structuredClone(state); return 1101; };
      assert.throws(() => prepare(f), /identity changed/);
    }
    if (mode === 'commit-room') {
      const pending = prepare(f); f.rt.room = { ...f.rt.room };
      assert.throws(() => Therapist.commitBreatherEntry(f.rt, pending.plan), /identity changed/);
    }
    assert.equal(f.state.campaign.phase, 'R1');
    assert.equal(f.state.players.host.sanity, 50);
  };
  for (const mode of ['report-player', 'report-reset', 'clock-state', 'commit-room']) replace(mode);
});

test('all runtime and participant room aliases agree before the room pulse', () => {
  for (const mutate of [
    f => { f.state.physicalRoomId = 'room-b'; },
    f => { f.rt.room = { roomId: 'room-b' }; },
    f => { f.state.physicalRoomId = null; },
    f => { f.state.players.p2.physicalRoomId = 'room-b'; }
  ]) {
    const f = fixture(); Therapist.setup(f.rt); mutate(f);
    assert.throws(() => prepare(f), /Conflicting runtime room aliases|Conflicting participant room aliases|Invalid runtime room alias/);
    assert.equal(f.state.players.host.sanity, 50);
  }
});

test('single authoritative campaign attachment is required even when both aliases point to the same object', () => {
  const f = fixture(); f.state.extensions = { campaign: f.state.campaign };
  assert.throws(() => Therapist.setup(f.rt), /one authoritative attachment/);
  assert.equal(Object.hasOwn(f.state, 'professionTherapist'), false);
});

test('checkpoint receipts require campaign-party source and recipient IDs', () => {
  for (const field of ['source', 'recipient']) {
    const f = fixture(); Therapist.setup(f.rt); const pending = prepare(f); Therapist.commitBreatherEntry(f.rt, pending.plan);
    const saved = structuredClone(f.state.professionTherapist), entry = saved.entries[0];
    if (field === 'source') {
      entry.sourceActorId = 'intruder';
      entry.entryKey = JSON.stringify(['run-R1', entry.phaseId, 'intruder', 'profession-51']);
      saved.processed[0].sourceActorIds = ['intruder'];
    } else entry.recipients[1].id = 'intruder';
    assert.throws(() => Therapist.validateState(f.rt, saved), /outside campaign party/);
  }
});

test('zero-source accepted breather has a durable processed marker; deleting it fails closed', () => {
  const f = fixture(); f.state.players.host.classId = 'profession-1'; Therapist.setup(f.rt);
  const pending = prepare(f); assert.equal(pending.therapistSources, 0); Therapist.commitBreatherEntry(f.rt, pending.plan);
  assert.deepEqual(f.state.professionTherapist.processed[0].sourceActorIds, []);
  assert.equal(f.state.professionTherapist.entries.length, 0);
  assert.equal(Therapist.validateState(f.rt), true);
  f.state.professionTherapist.processed = [];
  assert.throws(() => Therapist.validateState(f.rt), /missing its processed-entry marker/);
  delete f.state.professionTherapist;
  assert.throws(() => Therapist.validateState(f.rt), /missing its processed-entry marker/);
});

test('no timers, status cleanup, cost, uses, or health changes are invented', () => {
  const f = fixture({ hostSanity: 0 }); Therapist.setup(f.rt);
  const beforeItems = JSON.stringify(f.state.items), beforeHealth = f.state.players.host.health;
  const pending = prepare(f);
  assert.equal(Object.hasOwn(pending, 'durationMs'), false);
  Therapist.commitBreatherEntry(f.rt, pending.plan);
  assert.equal(f.state.players.host.sanity, 10);
  assert.equal(f.state.players.host.health, beforeHealth);
  assert.equal(JSON.stringify(f.state.items), beforeItems);
  assert.equal(Therapist.DATA.tiers.find(t => t.tier === 3).status, 'PENDING_CALM_CONSUMER_AND_COMPOSITION_REVIEW');
});

test('checkpoint rejects receipt room drift while retaining valid historical room receipts', () => {
  const f = fixture(); Therapist.setup(f.rt);
  const pending = prepare(f); Therapist.commitBreatherEntry(f.rt, pending.plan);
  const saved = structuredClone(f.state.professionTherapist);
  assert.equal(Therapist.validateState(f.rt, saved), true);
  saved.entries[0].roomId = 'room-b';
  assert.throws(() => Therapist.validateState(f.rt, saved), /room disagrees with its processed-entry marker/);
  assert.equal(Therapist.validateState(f.rt), true);
});

test('checkpoint requires identical frozen recipients for every source pulse in one entry', () => {
  const f = fixture({ secondTherapist: true }); f.state.campaign.partyAtStart.push('p3'); Therapist.setup(f.rt);
  const pending = prepare(f); Therapist.commitBreatherEntry(f.rt, pending.plan);
  const saved = structuredClone(f.state.professionTherapist);
  assert.equal(Therapist.validateState(f.rt, saved), true);
  saved.entries[1].recipients = saved.entries[1].recipients.filter(row => row.id !== 'host');
  assert.throws(() => Therapist.validateState(f.rt, saved), /disagree on their accepted recipient set/);
  assert.equal(Therapist.validateState(f.rt), true);
});

test('checkpoint requires source-order Sanity pulses to form one capped sequence', () => {
  const f = fixture({ secondTherapist: true, hostSanity: 75, p2Sanity: 89, p3Sanity: 0 }); f.state.campaign.partyAtStart.push('p3'); Therapist.setup(f.rt);
  const pending = prepare(f); Therapist.commitBreatherEntry(f.rt, pending.plan);
  const saved = structuredClone(f.state.professionTherapist);
  assert.equal(Therapist.validateState(f.rt, saved), true);
  const host = saved.entries[1].recipients.find(row => row.id === 'host');
  host.before = 10; host.after = 30;
  assert.throws(() => Therapist.validateState(f.rt, saved), /Sanity sequence is incoherent|Invalid Therapist Sanity result/);
  assert.equal(Therapist.validateState(f.rt), true);
});
