'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const H = require('./haunt.js');

function startR1(extra = {}) {
  const h = H.createHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 1, startAt: 1000 }, extra));
  h.addPlayer({ id: 'p1', name: 'Host' });
  h.addPlayer({ id: 'p2', name: 'Guest' });
  h.addPlayer({ id: 'p3', name: 'Witness' });
  let now = 1000;
  let seq = 0;
  const cmd = (pid, type, fields = {}) => {
    const res = h.dispatch(pid, Object.assign({
      type,
      commandId: `c-${++seq}`,
      stopGeneration: h.engine._state.stopGeneration,
    }, fields), now);
    return res;
  };
  assert.equal(cmd('p1', 'begin').ok, true);
  assert.equal(cmd('p1', 'pickup', { offeringId: 'off-01' }).ok, true);
  assert.equal(cmd('p3', 'pickup', { offeringId: 'off-02' }).ok, true);
  assert.equal(cmd('p2', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.equal(cmd('p2', 'pickup', { offeringId: 'off-03' }).ok, true);
  assert.equal(cmd('p1', 'start').ok, true);
  return { h, cmd, advance: (ms) => { now += ms; h.advanceTo(now); }, getNow: () => now };
}

test('host-drop pause freezes play clock and blocks gameplay commands until host returns', () => {
  const g = startR1();
  assert.equal(g.h.getPhase(), 'R1');
  assert.equal(g.h.isHostPaused(), false);
  const vtBefore = g.h.getNow();

  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.h.getSnapshot('p2').haunt.hostPaused, true);
  assert.equal(g.h.getSnapshot('p2').haunt.pauseReason, 'host-disconnected');

  // Play clock stays frozen while host is gone
  g.advance(15000);
  assert.equal(g.h.getNow(), vtBefore);

  // Guest gameplay blocked, allStop/trackingState still allowed
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall' }).error.code, 'HOST_PAUSED');
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);

  // Host reconnect resumes match
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall' }).ok, true);
  g.advance(500);
  assert.equal(g.h.getNow(), vtBefore + 500);
});

test('tracking-loss blocks outgoing actions immediately and delays immunity by TRACKING_IMMUNITY_DELAY_MS', () => {
  assert.equal(H.TRACKING_IMMUNITY_DELAY_MS, 2500);
  const g = startR1({ trackingImmunityDelayMs: 2500 });
  const hpBefore = g.h.getSnapshot('p2').you.hp;

  // Player 2 loses tracking: outgoing actions immediately blocked, NOT yet immune
  const lost = g.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(lost.ok, true);
  assert.equal(lost.trackingImmune, false);
  assert.equal(g.h.getSnapshot('p2').you.trackingState, 'lost');
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall' }).error.code, 'TRACKING_LOST');
  // Player 1 is completely unaffected
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'corner-a' }).ok, true);

  // Force a melee attack landing at +1000 ms (before 2500 ms anti-cheat delay) via coarse 4000 ms jump
  const brain = g.h.getBrain();
  const cp = g.h.checkpoint();
  const bState = cp.brain;
  bState.nodeId = 'hall-fork';
  bState.state = 'Attack';
  bState.chase = { targetId: 'p2', lastInputAt: cp.vt, nextAttackAt: cp.vt + 2000 };
  bState.attack = { targetId: 'p2', nodeId: 'hall-fork', telegraphAt: cp.vt, hitAt: cp.vt + 1000 };
  g.h.restore(cp);

  // Even a single coarse jump past both hitAt (+1000) and delay (+2500) must apply the hit FIRST!
  g.advance(4000);
  const after = g.h.getSnapshot('p2');
  assert.ok(after.you.hp < hpBefore, 'attack landing before anti-cheat delay must still deal damage');
  assert.equal(after.you.trackingImmune, true, 'immunity activates after delay elapses');
  assert.equal(after.players.find((p) => p.id === 'p1').trackingImmune, false, 'other player unaffected');

  // Recovering tracking clears immunity and re-enables actions
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall' }).ok, true);
  assert.ok(brain);
});

test('tracking-loss state and hostPaused survive checkpoint/restore', () => {
  const g = startR1();
  assert.equal(g.cmd('p2', 'trackingState', { state: 'limited' }).ok, true);
  g.h.setConnected('p1', false, g.getNow());
  const cp = JSON.stringify(g.h.checkpoint());
  const restored = H.createHaunt({ roomId: 'minotaur-room-a', seed: 1, checkpoint: cp });
  assert.equal(restored.isHostPaused(), true);
  assert.equal(restored.getSnapshot('p2').you.trackingState, 'limited');
  assert.equal(restored.getSnapshot('p2').you.trackingImmune, false);
});

function advanceToBreather1() {
  const { makeGame, runUntil } = require('./haunt-harness.js');
  const g = makeGame('minotaur-room-a', 1);
  runUntil(g, () => g.h.getPhase() === 'BREATHER_1', 180000);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  return g;
}

test('host seat expiry during BREATHER_1 promotes connected guest and advances breather without throwing', () => {
  const g = advanceToBreather1();
  g.h.setConnected('p1', false, g.now);
  assert.equal(g.h.isHostPaused(), true);
  const exp = g.h.expireSeat('p1', g.now);
  assert.equal(exp.ok, true);
  assert.equal(exp.promotedHost, 'p2');
  assert.equal(exp.hostResumed, true);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.getCampaign().hostActorId, 'p2');
  assert.equal(g.h.isHostPaused(), false);
  // Advance past BREATHER_MS (45 s) — must NOT throw "Only the host can advance a breather"
  g.now += H.BREATHER_MS;
  g.h.advanceTo(g.now);
  assert.equal(g.h.getPhase(), 'R2');
});

test('host seat expiry with only disconnected players keeps match paused until promoted host reconnects; expiring all does not throw', () => {
  const g = advanceToBreather1();
  g.h.setConnected('p2', false, g.now);
  g.h.setConnected('p3', false, g.now);
  g.h.setConnected('p1', false, g.now);
  const exp = g.h.expireSeat('p1', g.now);
  assert.equal(exp.promotedHost, 'p2');
  assert.equal(exp.hostResumed, false);
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(g.h.getCampaign().hostActorId, 'p2');
  assert.equal(g.h.isHostPaused(), true);

  // Reconnecting promoted host clears hostPaused and lets breather advance
  g.h.setConnected('p2', true, g.now);
  assert.equal(g.h.isHostPaused(), false);
  g.now += H.BREATHER_MS;
  g.h.advanceTo(g.now);
  assert.equal(g.h.getPhase(), 'R2');

  // Expiring all remaining players during BREATHER_1 never throws on advanceTo
  const g2 = advanceToBreather1();
  for (const id of ['p1', 'p2', 'p3']) g2.h.setConnected(id, false, g2.now);
  for (const id of ['p1', 'p2', 'p3']) g2.h.expireSeat(id, g2.now);
  assert.equal(g2.h.getHost(), null);
  assert.doesNotThrow(() => {
    g2.now += H.BREATHER_MS;
    g2.h.advanceTo(g2.now);
  });
});
