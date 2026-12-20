'use strict';

// A heartbeat belongs to a live action. It must not be forgotten when an
// unrelated player's commands fill the general-purpose replay cache. Only
// these plain records are saved. The lookup dies with the channel and is
// rebuilt once on the first heartbeat after loading a checkpoint.
const byChannel = new WeakMap();

function renewLease(hold, commandId, now, leaseExpiresAt, fields) {
  let history = byChannel.get(hold);
  if (!history) {
    history = new Map(hold.renewals || []);
    byChannel.set(hold, history);
  }
  const previous = history.get(commandId);
  if (previous) return { ...previous, replayed: true };

  const response = { ok: true, acked: true, ...fields, leaseExpiresAt };
  hold.holdAcknowledgedAt = now;
  hold.leaseExpiresAt = leaseExpiresAt;
  (hold.renewals ||= []).push([commandId, response]);
  history.set(commandId, response);
  return { ...response };
}

// Before renewals lived on the hold, a checkpoint could still contain
// a recent successful reply. Import only replies for this seat and channel.
function restoreRenewals(holds, seen) {
  for (const [playerId, hold] of holds) {
    if (hold.renewals) continue;
    const prefix = playerId + ':';
    for (const [key, reply] of seen) {
      if (reply?.ok && reply.acked && reply.channelId === hold.id && key.startsWith(prefix)) {
        (hold.renewals ||= []).push([key.slice(prefix.length), { ...reply }]);
      }
    }
  }
}

module.exports = { renewLease, restoreRenewals };
