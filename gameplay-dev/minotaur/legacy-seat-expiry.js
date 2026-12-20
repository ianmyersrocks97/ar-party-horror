'use strict';

// The host owns the reservation clock. A group of departures observed on
// one poll has one final roster and can promote at most one successor.
function expireLegacySeats(S, ids, real, hooks) {
  const due = new Set(Array.isArray(ids) ? ids : []);
  const leaving = hooks.playersSorted().filter((p) => due.has(p.id) && !p.connected);
  if (Number.isFinite(real)) {
    // If the disconnect grace period ends on this exact tick, judge the
    // remaining party after removal. Earlier losses still stand.
    if (leaving.length) S.expiryAtVt = S.vt + (real - S.lastReal);
    try { hooks.advanceTo(real); } finally { delete S.expiryAtVt; }
  }
  if (!leaving.length) return { ok: false, expired: false };

  const previousHost = S.host;
  for (const p of leaving) {
    hooks.releaseSeat(p);
    S.players.delete(p.id);
  }
  hooks.syncBrainPlayers?.();

  let promotedHost = null;
  let hostResumed = false;
  if (leaving.some((p) => p.id === previousHost)) {
    const survivors = hooks.playersSorted();
    const next = survivors.find((p) => p.connected) || survivors[0];
    S.host = next ? next.id : null;
    if (next) {
      for (const campaign of [S.camp, S.preStopCamp]) {
        if (campaign?.partyAtStart.includes(S.host)) campaign.hostActorId = S.host;
      }
      promotedHost = S.host;
      if (next.connected) {
        hostResumed = S.hostPaused;
        S.hostPaused = false;
      } else if (S.pauseOnHostDisconnect && S.camp && !hooks.terminal.includes(S.camp.phase) && !S.stopped) {
        if (!S.hostPaused) hooks.cancelChannels('host-disconnected');
        S.hostPaused = true;
      }
      hooks.log('host-promoted', { previousHost, newHost: S.host, reason: 'host-seat-expired' });
    } else {
      hostResumed = S.hostPaused;
      S.hostPaused = false;
      hooks.cancelChannels('host-expired');
      hooks.onEmpty?.();
      hooks.log('host-expired', { previousHost });
    }
  }
  if (!S.hostPaused && !S.stopped && S.players.size) {
    hooks.validateChannels();
    hooks.checkLose();
  }
  return { ok: true, expired: true, promotedHost, hostResumed };
}

function legacyPartyWiped(S, graceMs) {
  if (!S.players.size) return false;
  for (const p of S.players.values()) {
    if (p.downed) continue;
    const gone = p.goneMs || 0;
    if (p.connected || gone < graceMs) return false;
    if (gone === graceMs && S.vt === S.expiryAtVt) return false;
  }
  return true;
}

// Most legacy encounters use the same inventory, holds, revives and attacks.
// The individual engines own relic penalties, thaws and special projectiles.
function releaseCombatSeat(S, p, cancelHold, dropAttack) {
  for (const item of S.items.values()) {
    if (item.state !== 'CARRIED' || item.carriedBy !== p.id) continue;
    item.state = 'STAGED';
    item.carriedBy = null;
    item.nodeId = p.nodeId;
  }
  cancelHold(p.id, 'seat-expired');
  S.revives = S.revives.filter((r) => r.reviverId !== p.id && r.targetId !== p.id);
  for (const attack of S.attacks.slice()) {
    if (attack.targetId === p.id) dropAttack(attack, 'seat-expired');
  }
}

module.exports = { expireLegacySeats, legacyPartyWiped, releaseCombatSeat };
